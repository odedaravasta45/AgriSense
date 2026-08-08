from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pathlib import Path
import io, re, pickle
import numpy as np

try:
    import pdfplumber
except Exception:
    pdfplumber = None
try:
    from pypdf import PdfReader
except Exception:
    PdfReader = None

app=FastAPI(title='AgriSense API',version='1.0.0')
app.add_middleware(CORSMiddleware,allow_origins=['*'],allow_credentials=True,allow_methods=['*'],allow_headers=['*'])
MODEL_PATH=Path(__file__).parent/'models'/'crop_model.pkl'

ALIASES={
'N':['nitrogen','nitrogen (n)','n'],
'P':['phosphorus','phosphorus (p)','phosphate','p'],
'K':['potassium','potassium (k)','potash','k'],
'temperature':['temperature','temperature (°c)','temperature (c)','temp'],
'humidity':['humidity','relative humidity','humidity (%)'],
'ph':['soil ph','soil pH','pH','ph'],
'rainfall':['rainfall','rainfall (mm)','rain','annual rainfall']}
LABELS={'N':'Nitrogen','P':'Phosphorus','K':'Potassium','temperature':'Temperature','humidity':'Humidity','ph':'Soil pH','rainfall':'Rainfall'}
UNITS={'N':'kg/ha','P':'kg/ha','K':'kg/ha','temperature':'°C','humidity':'%','ph':'pH','rainfall':'mm'}

# Practical, non-prescriptive crop guidance. Keep this dataset editable in crop_info.py if desired.
CROP_INFO={
'rice':{'duration':'~3–6 months depending on variety and transplant/direct-seeding system.','season':'Typically warm, wet growing periods; exact season depends on region and irrigation.','harvest':'Harvest when grain maturity and moisture are appropriate for the variety and local practice.','lifecycle':['Seed selection & nursery/direct seeding','Establishment and early vegetative growth','Tillering','Panicle initiation and flowering','Grain filling and maturation','Harvest and drying'],'diseases':['Blast','Bacterial leaf blight','Sheath blight','Brown spot'],'fertilizers':['Nitrogen sources: urea or other locally recommended N fertilizers','Phosphorus sources: DAP, SSP or another soil-test-based P source','Potassium sources: MOP/KCl or SOP where appropriate','Organic amendments: well-decomposed compost or farmyard manure','Micronutrients only when a soil/plant test indicates a need'],'pesticides':['For blast: use an approved fungicide only after confirming diagnosis and label fit.','For bacterial diseases: prioritize clean seed, sanitation and locally recommended bactericidal/management practices.','For sheath blight: approved fungicide programs may be used according to local label and disease pressure.','For insects: use integrated pest management first; select a registered insecticide only after pest identification.']},
'wheat':{'duration':'~4–6 months depending on variety and temperature.','season':'Usually a cool-season crop; sowing window varies strongly by region.','harvest':'Harvest after physiological maturity when grain moisture is suitable for safe storage.','lifecycle':['Germination and emergence','Tillering','Stem elongation','Booting and heading','Flowering','Grain filling and maturity'],'diseases':['Stripe/yellow rust','Leaf rust','Powdery mildew','Karnal bunt in susceptible areas'],'fertilizers':['Nitrogen fertilizers such as urea, split according to local recommendation','DAP or other P source where soil test indicates need','MOP/SOP for potassium where required','Compost/FYM as an organic-matter amendment','Zinc or other micronutrients only when deficiency is confirmed'],'pesticides':['For rusts: use a locally registered fungicide after confirming the disease.','For weeds: choose a crop-safe, locally registered herbicide based on weed identification.','For insects: use IPM and a registered insecticide only when monitoring shows treatment is justified.']},
'cotton':{'duration':'~5–7 months depending on variety and climate.','season':'Warm growing season; planting window varies by region and rainfall.','harvest':'Bolls are harvested as they open and lint reaches suitable maturity/dryness.','lifecycle':['Germination and seedling establishment','Vegetative growth','Square formation','Flowering','Boll development','Boll opening and picking'],'diseases':['Fusarium wilt','Verticillium wilt','Bacterial blight','Alternaria leaf spot'],'fertilizers':['Nitrogen source such as urea according to soil test and crop stage','P sources such as SSP/DAP when indicated','K sources such as MOP/SOP when indicated','Organic manure/compost','Micronutrients only after deficiency assessment'],'pesticides':['For bollworms: use pheromone traps/monitoring and IPM; use only a registered insecticide if threshold is reached.','For fungal wilts/spots: prioritize seed health, sanitation and approved fungicide options where applicable.','Avoid routine pesticide spraying without pest/disease identification.']},
'maize':{'duration':'~3–5 months depending on hybrid and environment.','season':'Warm-season crop; timing depends on rainfall and irrigation.','harvest':'Harvest when kernels reach target maturity and moisture for the intended use.','lifecycle':['Germination and emergence','Vegetative leaf development','Tasseling','Silking','Kernel development','Physiological maturity'],'diseases':['Fall armyworm damage','Turcicum leaf blight','Maydis leaf blight','Downy mildew'],'fertilizers':['N fertilizer such as urea in split applications based on soil test','DAP/SSP or other P source where indicated','MOP/SOP for K where required','Compost/FYM','Zinc only where soil/plant test supports deficiency'],'pesticides':['For fall armyworm: scout early, use IPM and approved insecticide options only when necessary.','For leaf blights: use locally registered fungicides after disease confirmation.','For weeds: select crop-safe herbicide based on identified weed species and label.']},
'potato':{'duration':'~3–5 months depending on variety and temperature.','season':'Cool-season crop; exact planting window is region dependent.','harvest':'Harvest after skin set or when tubers reach the required market maturity.','lifecycle':['Sprouting and emergence','Vegetative canopy growth','Tuber initiation','Tuber bulking','Maturation and harvest'],'diseases':['Late blight','Early blight','Black scurf','Bacterial wilt'],'fertilizers':['NPK program based on soil test and expected yield','P-rich starter where indicated','Potassium source such as MOP/SOP according to soil test','Well-decomposed organic matter','Calcium/magnesium/micronutrients only when deficiency is demonstrated'],'pesticides':['For late/early blight: approved fungicide program should be based on diagnosis and local disease pressure.','For bacterial wilt: sanitation, certified seed and field hygiene are more important than curative sprays.','For insects: monitor and use registered insecticides only when thresholds justify treatment.']},
}

def extract_text(data:bytes):
    text=''
    if pdfplumber:
        try:
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                text='\n'.join((p.extract_text() or '') for p in pdf.pages)
        except Exception: pass
    if not text.strip() and PdfReader:
        try:
            reader=PdfReader(io.BytesIO(data)); text='\n'.join((p.extract_text() or '') for p in reader.pages)
        except Exception: pass
    return text

def first_number(text,aliases):
    if not text:return None
    a=sorted(set(aliases),key=len,reverse=True)
    pat=r'(?i)(?:'+ '|'.join(re.escape(x) for x in a) + r')\s*(?:\([^)]*\))?\s*(?:[:=,-]|is)?\s*(-?\d+(?:\.\d+)?)'
    m=re.search(pat,text)
    return float(m.group(1)) if m else None

def parse(text):
    vals={};sources={}
    for k,a in ALIASES.items():
        vals[k]=first_number(text,a)
        if vals[k] is not None:sources[k]='Extracted from PDF'
    return vals,sources

def model():
    if not MODEL_PATH.exists(): raise HTTPException(500,'crop_model.pkl not found. Put your trained model in backend/models/crop_model.pkl')
    with open(MODEL_PATH,'rb') as f:return pickle.load(f)

def info(crop):
    c=str(crop).strip().lower()
    if c in CROP_INFO:return CROP_INFO[c]
    return {'duration':'Crop-specific timing is not configured yet.','season':'Follow the crop and region-specific sowing calendar.','harvest':'Use variety maturity and local harvest indicators.','lifecycle':['Establishment','Vegetative growth','Reproductive development','Maturity and harvest'],'diseases':['Disease information is not configured for this crop yet.'],'fertilizers':['Use a soil-test-based NPK plan.','Add organic matter where appropriate.','Apply micronutrients only when deficiency is confirmed.'],'pesticides':['Identify the pest/disease first.','Use integrated pest management and only locally registered products according to label.']}

class Inputs(BaseModel):
    N:float;P:float;K:float;temperature:float;humidity:float;ph:float;rainfall:float

@app.get('/api/health')
def health():return {'ok':True,'model_present':MODEL_PATH.exists()}

@app.post('/api/analyze-report')
async def analyze_report(file:UploadFile=File(...)):
    if not file.filename.lower().endswith('.pdf'):raise HTTPException(400,'Please upload a PDF soil report.')
    data=await file.read();text=extract_text(data);vals,sources=parse(text)
    missing=[{'key':k,'label':LABELS[k],'unit':UNITS[k]} for k,v in vals.items() if v is None]
    return {'filename':file.filename,'text_found':bool(text.strip()),'values':vals,'sources':sources,'missing':missing}

@app.post('/api/predict')
def predict(x:Inputs):
    try:
        m=model();arr=np.array([[x.N,x.P,x.K,x.temperature,x.humidity,x.ph,x.rainfall]])
        crop=str(m.predict(arr)[0]);ci=info(crop)
        return {'crop':crop.title(),'summary':'The recommendation is based on N, P, K, temperature, humidity, soil pH and rainfall.','info':ci}
    except HTTPException: raise
    except Exception as e: raise HTTPException(500,f'Prediction failed: {e}')
