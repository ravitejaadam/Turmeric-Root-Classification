# TurmeriScan AI - Complete Setup Guide

## Project Structure
```
turmeric_2/
├── app.py                         # Flask backend + static file server
├── turmeric_mobilenet_final.keras  # MobileNet classifier (6 classes)
├── requirements.txt               # Python dependencies
├── index.html             # Home / landing page
├── upload.html            # Upload & prediction page
├── script.js              # Frontend JavaScript
├── style.css              # Styles
└── assets/                # Images
    └── hero/              # Sample turmeric images
```

---

## Quick Start

### 1. Install Dependencies
```powershell
cd d:\turmeric_2
pip install -r requirements.txt
```

### 2. Start the Server
```powershell
python app.py
```
The server starts on `http://127.0.0.1:5000`

### 3. Open the App
Navigate to **http://127.0.0.1:5000** in your browser.  
Flask serves both the frontend pages and the prediction API from a single server.

---

## How It Works

```
1. User opens http://127.0.0.1:5000 (landing page)
2. User clicks "Get Started" → upload page
3. User uploads/drags a turmeric image
4. Frontend calls /health to verify model status
5. Frontend POSTs image to /predict
6. Flask preprocesses image (224x224, RGB, MobileNet preprocess_input)
7. Flask runs model.predict() → 6-class classification
8. Flask returns {quality, confidence, grade}
9. Frontend displays result with color-coded badge
```

---

## Model Classes (6 categories)

| Class | Label | Grade |
|-------|-------|-------|
| 0 | Kadapa Halad (Grade A) | Good |
| 1 | Kadapa Kani (Grade B) | Average |
| 2 | Shelam Gatta (Grade B) | Average |
| 3 | Shelam Halad (Grade A) | Good |
| 4 | Shelam Halad (Grade B) | Average |
| 5 | Shelam Kani (Grade C) | Poor |

---

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Landing page (index.html) |
| `/upload` or `/upload.html` | GET | Upload & prediction page |
| `/health` | GET | Check model status |
| `/predict` | POST | Submit image for prediction |
| `/api` | GET | API info (JSON) |

### Health Check Response
```json
{
  "status": "ok",
  "model_loaded": true,
  "model_path": "turmeric_mobilenet_final.keras",
  "image_size": [224, 224],
  "class_labels": {
    "0": "Kadapa Halad (Grade A)",
    "1": "Kadapa Kani (Grade B)",
    "2": "Shelam Gatta (Grade B)",
    "3": "Shelam Halad (Grade A)",
    "4": "Shelam Halad (Grade B)",
    "5": "Shelam Kani (Grade C)"
  }
}
```

### Prediction Response
```json
{
  "status": "success",
  "result": {
    "predicted_class": 3,
    "quality": "Shelam Halad (Grade A)",
    "confidence": 94.5,
    "grade": "good",
    "all_probabilities": [0.01, 0.02, 0.01, 0.945, 0.01, 0.005]
  }
}
```

---

## Common Issues & Fixes

### Model Not Found
```
MODEL FILE NOT FOUND: turmeric_mobilenet_final.keras
```
**Fix:** Ensure `turmeric_mobilenet_final.keras` is in the same folder as `app.py`

### CORS Errors
If opening `upload.html` directly as a file, use the Flask server instead: `http://127.0.0.1:5000/upload`

### Image Preprocessing
The backend automatically handles:
- Grayscale → RGB conversion
- RGBA → RGB conversion
- Resize to 224×224
- MobileNet preprocess_input (ImageNet-compatible)
- Batch dimension addition

---

## Requirements

- Python 3.10+
- TensorFlow >= 2.13.0
- Flask >= 2.3.0
- Flask-CORS >= 4.0.0
- Pillow >= 10.0.0
- NumPy >= 1.24.0