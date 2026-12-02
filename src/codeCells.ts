export type CodeCell = {
  id: string;
  title: string;
  source: string;
  file?: string;
  code: string;
  explanation: string;
  output: string;
};

export const trainingCells: CodeCell[] = [
  {
    id: 'install',
    title: 'Install the libraries',
    source: 'Stage 3 notebook · cell 2',
    code: `%pip -q install kagglehub scikit-learn==1.6.1`,
    explanation: 'KaggleHub downloads the dataset. scikit-learn supplies the tools for splitting the records, preparing inputs, and fitting the Random Forest.',
    output: 'The notebook environment, with the same scikit-learn version recorded in the model archive.',
  },
  {
    id: 'imports',
    title: 'Import the tools',
    source: 'Stage 3 notebook · cell 3 · excerpt',
    code: `import numpy as np, pandas as pd, matplotlib.pyplot as plt
import sklearn, kagglehub, joblib, json, gc, hashlib, shutil
from pathlib import Path
from sklearn.model_selection import GroupShuffleSplit, GroupKFold
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestRegressor`,
    explanation: 'pandas handles the flight table. scikit-learn prepares the inputs and trains the model. joblib lets the notebook save the fitted pipeline for the app.',
    output: 'The Python tools used in the following cells.',
  },
  {
    id: 'load',
    title: 'Download and read the fare data',
    source: 'Stage 3 notebook · cell 5 · excerpt',
    code: `path=Path(kagglehub.dataset_download('yashdharme36/airfare-ml-predicting-flight-fares'))
raw=pd.read_csv(path/'Cleaned_dataset.csv')`,
    explanation: 'Read the domestic flight records from the Kaggle CSV. Each row includes a recorded fare, which is the value the model learns to estimate.',
    output: 'A pandas table called raw with flight details and recorded fares.',
  },
  {
    id: 'clean',
    title: 'Check the rows and build the weekday feature',
    source: 'Stage 3 notebook · cell 5 · excerpt',
    code: `raw['Date_of_journey']=pd.to_datetime(raw['Date_of_journey'],errors='raise')
df=raw.drop_duplicates().copy()
df['Journey_day']=df.Date_of_journey.dt.day_name()
df['row_id']=df.index.astype(int)
assert len(df)==445366 and not df.isna().any().any()
assert (df.Fare>0).all() and (df.Duration_in_hours>0).all()
assert df.Days_left.between(1,50).all()`,
    explanation: 'Parse the travel date, remove duplicate rows, and turn each departure date into a weekday. The checks stop the notebook if the data has missing values, nonpositive fares or durations, or lead times outside 1–50 days.',
    output: '445,366 checked records with a departure weekday and a row ID for tracking.',
  },
  {
    id: 'split',
    title: 'Split the data before fitting',
    source: 'Stage 3 notebook · cells 5 & 7 · combined excerpt',
    code: `df['group']=df[['Date_of_journey','Flight_code','Source','Destination']].astype(str).agg('|'.join,axis=1)
early=df[df.Days_left<=40].copy()
outer=df[df.Days_left>40].copy()
def split(frame, fraction, seed):
    a,b=next(GroupShuffleSplit(n_splits=1,test_size=fraction,random_state=seed).split(frame,groups=frame.group))
    return frame.iloc[a].copy(),frame.iloc[b].copy()
remain,inside=split(early,.10,42)
remain,cal=split(remain,1/6,43)
fit,valid=split(remain,.20,44)`,
    explanation: 'Keep cabin rows from the same dated flight and route together. The model fits on one set and uses validation to choose inputs. Days 41–50 are set aside separately to see how the model performs further ahead.',
    output: 'Five separate sets for fitting, validation, calibration reserve, 1–40 day testing, and 41–50 day testing.',
  },
  {
    id: 'preprocess',
    title: 'Prepare categories and numbers',
    source: 'Stage 3 notebook · cell 9 · adapted excerpt',
    code: `num=[f for f in features if f in ['Days_left','Duration_in_hours']]
cat=[f for f in features if f not in num]
preprocessor = ColumnTransformer([
    ('cat', OneHotEncoder(handle_unknown='ignore'), cat),
    ('num', 'passthrough', num),
])`,
    explanation: 'Turn words like airline and cabin into yes-or-no indicators. Pass the number of days before departure and the flight duration through as numbers. The pipeline learns the category list from the fitting data.',
    output: 'Numeric inputs for the regression trees.',
  },
  {
    id: 'forest',
    title: 'Build the Random Forest pipeline',
    source: 'Stage 3 notebook · cell 9 · adapted excerpt',
    code: `regressor = RandomForestRegressor(
    n_estimators=20, max_depth=12, min_samples_split=10,
    min_samples_leaf=10, max_features=.7,
    random_state=SEED, n_jobs=N_JOBS,
)
pipeline = Pipeline([('preprocessor', preprocessor), ('regressor', regressor)])`,
    explanation: 'Connect preprocessing to 20 regression trees. Each tree estimates a fare, and the forest averages the tree estimates.',
    output: 'One pipeline that accepts flight details and returns a fare after fitting.',
  },
  {
    id: 'train',
    title: 'Fit a candidate on recorded fares',
    source: 'Stage 3 notebook · cells 3, 9 & 11 · combined excerpt',
    code: `SEED=42
FIT_CAP=80000
def sample_fit(x):
    return x.sample(n=min(FIT_CAP,len(x)),random_state=SEED).sort_values('row_id')
fit_sample=sample_fit(fit)

m = make_model(features)
m.fit(fit_sample[features], fit_sample.Fare)
p = m.predict(valid[features])`,
    explanation: 'Use the same sample of up to 80,000 fitting rows for each set of features. Flight details are the inputs, and the recorded fare is the answer the trees learn from. Then predict fares on the separate validation set.',
    output: 'A fitted candidate and its validation predictions.',
  },
  {
    id: 'select',
    title: 'Select the seven inputs used by the app',
    source: 'Stage 3 notebook · cell 11 · adapted excerpt',
    code: `for f in EXTRA:
    if f in chosen:
        continue
    features = BASE + chosen + [f]
    m, score, seconds = candidate(features)
    if score['MAE'] < best_mae:
        best_mae = score['MAE']
        winner = (f, m)
# Continue with the winning feature at the next level.`,
    explanation: 'Try each remaining feature and keep the one with the lowest mean absolute error on validation. The forest settings stay the same throughout. At level L7, duration and airline have joined the five starting inputs. The app serves that saved seven-input model.',
    output: 'The L7 input list and the fitted Random Forest for that level.',
  },
  {
    id: 'evaluate',
    title: 'Evaluate and save the fitted pipeline',
    source: 'Stage 3 notebook · cell 15 · excerpt',
    code: `for level,features in levels.items():
    m=models[level]; joblib.dump(m,OUT/f'{level}_rf.joblib',compress=3)
    for name,frame in [('validation',valid),('calibration',cal),('interpolation',inside),('extrapolation',outer)]:
        p=m.predict(frame[features])
        rows.append({'level':level,'features':len(features),'partition':name,'records':len(frame),**metrics(frame.Fare,p)})
bench=pd.DataFrame(rows); bench.to_csv(OUT/'benchmark.csv',index=False)`,
    explanation: 'Compare the fitted pipeline’s estimates with recorded fares in each set. Model reports the results from the two held-out tests on this historical dataset.',
    output: 'The saved L7_rf.joblib pipeline and benchmark.csv scores.',
  },
];

export const appCells: CodeCell[] = [
  {
    id: 'predict',
    title: 'Load the saved model and estimate a fare',
    source: 'backend/research.py · excerpt',
    file: 'backend/research.py',
    code: `with ZipFile(ARCHIVE) as archive:
    pipeline = joblib.load(io.BytesIO(archive.read("L7_rf.joblib")))

def predict(frame):
    return model().predict(frame.loc[:, FEATURES])`,
    explanation: 'FastAPI loads the archived fitted pipeline. It puts the seven columns in the expected order and lets that pipeline preprocess the values and estimate the fare.',
    output: 'One prediction in Indian rupees for each row sent to the model.',
  },
  {
    id: 'explain',
    title: 'Explain the estimate with SHAP or LIME',
    source: 'backend/attributions.py · excerpt',
    file: 'backend/attributions.py',
    code: `_, frame = resolve_scenarios(body)
fare = float(research.predict(frame)[0])
# Inside the request handler:
data = shap_breakdown(frame, fare) if method == "shap" else lime_local(frame, fare)`,
    explanation: 'Resolve the chosen flight reference and booking date, then calculate its fare. SHAP splits the difference from a starting fare across the inputs. LIME uses similar examples to build and check a simpler explanation.',
    output: 'The breakdown or local fit details shown on Explainable AI.',
  },
];
