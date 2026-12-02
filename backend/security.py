"""Small, dependency-free protections for the single-process public API."""
import ipaddress
import json
import threading
import time
from collections import defaultdict, deque
from collections.abc import Iterable


class ApiSecurityMiddleware:
    def __init__(self, app, settings):
        self.app = app
        self.settings = settings
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._hit_lock = threading.Lock()
        self._active_explanations = 0
        self._explanation_lock = threading.Lock()
        self._trusted = tuple(ipaddress.ip_network(value) for value in settings.trusted_proxy_cidrs)

    @staticmethod
    def _headers(scope):
        return {name.lower(): value for name, value in scope.get("headers", [])}

    def _trusted_peer(self, value):
        return any(value.version == network.version and value in network for network in self._trusted)

    def _client_key(self, scope, headers):
        peer_text = (scope.get("client") or ("unknown", 0))[0]
        try:
            peer = ipaddress.ip_address(peer_text)
        except ValueError:
            return "unknown"
        raw = headers.get(b"x-forwarded-for")
        if not raw or not self._trusted or not self._trusted_peer(peer):
            return peer.compressed
        try:
            forwarded = raw.decode("ascii")
            if len(forwarded) > 1024:
                return peer.compressed
            parts = [ipaddress.ip_address(part.strip()) for part in forwarded.split(",")]
            if not parts or len(parts) > 16:
                return peer.compressed
        except (UnicodeDecodeError, ValueError):
            return peer.compressed
        current = peer
        for hop in reversed(parts):
            if not self._trusted_peer(current):
                break
            current = hop
        return current.compressed

    @staticmethod
    def _group(path):
        if path in {"/api/health"}:
            return None
        if path in {"/api/explanations/shap", "/api/explanations/lime", "/api/explanations/booking-time"}:
            return "explanation"
        if path in {"/api/fares", "/api/flights/search", "/api/model-lab/run"} or (
            path.startswith("/api/examples/") and path.endswith("/reveal")
        ):
            return "compute"
        return "general"

    def _allow(self, key, group):
        limit = {"general": self.settings.rate_limit_requests_per_minute,
                 "compute": self.settings.compute_limit_requests_per_minute,
                 "explanation": self.settings.explanation_limit_requests_per_minute}[group]
        now = time.monotonic()
        cutoff = now - self.settings.rate_limit_window_seconds
        with self._hit_lock:
            queue = self._hits[(key, group)]
            while queue and queue[0] <= cutoff:
                queue.popleft()
            if len(queue) >= limit:
                return False, max(1, int(self.settings.rate_limit_window_seconds - (now - queue[0])))
            queue.append(now)
            if len(self._hits) > 10_000:
                stale = [item for item, values in self._hits.items() if not values or values[-1] <= cutoff]
                for item in stale:
                    self._hits.pop(item, None)
                while len(self._hits) > 10_000:
                    self._hits.pop(next(iter(self._hits)))
            return True, 0

    async def _reject(self, send, status, detail, headers: Iterable[tuple[bytes, bytes]] = ()):
        body = json.dumps({"detail": detail}, separators=(",", ":")).encode("utf-8")
        await send({"type": "http.response.start", "status": status,
                    "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()), *headers]})
        await send({"type": "http.response.body", "body": body})

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope.get("path", "").startswith("/api/"):
            await self.app(scope, receive, send)
            return
        if scope.get("method") == "OPTIONS":
            await self.app(scope, receive, send)
            return

        if len(scope.get("query_string", b"")) > self.settings.max_api_query_bytes:
            await self._reject(send, 414, "API query string is too long.")
            return

        group = self._group(scope["path"])
        if self.settings.rate_limit_enabled and group:
            headers = self._headers(scope)
            key = self._client_key(scope, headers)
            allowed, retry_after = self._allow(key, group)
            if not allowed:
                await self._reject(send, 429, "Too many requests. Please retry shortly.",
                                   [(b"retry-after", str(retry_after).encode())])
                return

        is_explanation = scope["path"] in {"/api/explanations/shap", "/api/explanations/lime"}
        if is_explanation:
            with self._explanation_lock:
                capacity_available = self._active_explanations < self.settings.explanation_concurrency
                if capacity_available:
                    self._active_explanations += 1
            if not capacity_available:
                await self._reject(send, 429, "Explanation capacity is busy. Please retry shortly.",
                                   [(b"retry-after", b"2")])
                return

        try:
            body_limit = self.settings.max_api_body_bytes
            content_length = self._headers(scope).get(b"content-length")
            if content_length:
                try:
                    declared = int(content_length)
                except ValueError:
                    await self._reject(send, 400, "Invalid Content-Length.")
                    return
                if declared < 0 or declared > body_limit:
                    await self._reject(send, 413, "API request body is too large.")
                    return

            if scope.get("method") != "OPTIONS":
                buffered = []
                received = 0
                while True:
                    message = await receive()
                    buffered.append(message)
                    if message["type"] == "http.request":
                        received += len(message.get("body", b""))
                        if received > body_limit:
                            await self._reject(send, 413, "API request body is too large.")
                            return
                        if not message.get("more_body", False):
                            break
                    elif message["type"] == "http.disconnect":
                        return
                index = 0

                async def replay():
                    nonlocal index
                    if index < len(buffered):
                        message = buffered[index]
                        index += 1
                        return message
                    return await receive()

                receive_for_app = replay
            else:
                receive_for_app = receive
            await self.app(scope, receive_for_app, send)
        finally:
            if is_explanation:
                with self._explanation_lock:
                    self._active_explanations -= 1




