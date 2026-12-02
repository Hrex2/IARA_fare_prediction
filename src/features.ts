export const features = [
  {name: 'Class', label: 'Cabin', detail: 'Cabin class of the reference flight.', kind: 'Category'},
  {name: 'Source', label: 'Origin', detail: 'City the flight leaves from.', kind: 'Category'},
  {name: 'Destination', label: 'Destination', detail: 'City the flight arrives in.', kind: 'Category'},
  {name: 'Days_left', label: 'Days before departure', detail: 'Calendar days from booking to departure.', kind: 'Number'},
  {name: 'Journey_day', label: 'Departure weekday', detail: 'Day of the week the flight departs.', kind: 'Category'},
  {name: 'Duration_in_hours', label: 'Duration', detail: 'Flight duration in hours, including fractions.', kind: 'Number'},
  {name: 'Airline', label: 'Airline', detail: 'Airline listed for the reference flight.', kind: 'Category'},
] as const;

export type Feature = typeof features[number]['name'];
