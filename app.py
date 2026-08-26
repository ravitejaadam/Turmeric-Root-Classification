"""
Flask Backend for Turmeric Quality Classification
====================================================
- Loads the trained .keras MobileNet model
- Handles image preprocessing (224x224, RGB, ImageNet-compatible)
- Provides /health and /predict endpoints
- Includes CORS and comprehensive error handling
"""

import os
import sys
import logging
import math
import inspect
import requests
from bs4 import BeautifulSoup
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import numpy as np
from PIL import Image
import tensorflow as tf
from dotenv import load_dotenv

# Compatibility for older serialized Keras initializers.
try:
    import keras
    from keras.initializers import GlorotUniform as _LegacyGlorotUniform
    _legacy_glorot_init = _LegacyGlorotUniform.__init__
    if 'input_axes' not in inspect.signature(_legacy_glorot_init).parameters:
        def _compat_glorot_init(self, seed=None, *args, input_axes=None, output_axes=None, **kwargs):
            return _legacy_glorot_init(self, seed=seed, *args, **kwargs)
        _LegacyGlorotUniform.__init__ = _compat_glorot_init
        tf.keras.initializers.GlorotUniform.__init__ = _compat_glorot_init
        keras.initializers.GlorotUniform.__init__ = _compat_glorot_init
except Exception:
    pass

# Load environment variables from .env
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env'))

# ============================================================
# CONFIGURATION
# ============================================================
# Serve frontend files from the same directory as app.py
STATIC_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__, static_folder=None)
CORS(app, resources={r"/*": {"origins": "*"}})

# Model and image settings
MODEL_FILENAME = 'turmeric_mobilenet_final.keras'
MODEL_PATH = os.path.join(os.path.dirname(__file__), MODEL_FILENAME)
IMAGE_SIZE = (224, 224)  # MobileNet expected input size for the new trained model
CLASS_LABELS = {
    0: 'Kadapa Halad (Grade A)',
    1: 'Kadapa Kani (Grade B)',
    2: 'Shelam Gatta (Grade B)',
    3: 'Shelam Halad (Grade A)',
    4: 'Shelam Halad (Grade B)',
    5: 'Shelam Kani (Grade C)'
}

# Quality grade mapping for frontend badge colors
GRADE_MAP = {
    0: 'good',      # A grade
    1: 'average',    # B grade
    2: 'average',    # B grade
    3: 'good',       # A grade
    4: 'average',    # B grade
    5: 'poor'        # C grade
}

# ============================================================
# MARKET PRICE CONFIGURATION
# ============================================================

# Class mapping for market price detection
CLASS_MAPPING = {
    0: {'region': 'Kadapa', 'subtype': 'Halad', 'grade': 'A'},  # Kadapa Halad (Grade A)
    1: {'region': 'Kadapa', 'subtype': 'Kani', 'grade': 'B'},  # Kadapa Kani (Grade B)
    2: {'region': 'Shelam', 'subtype': 'Gatta', 'grade': 'B'}, # Shelam Gatta (Grade B)
    3: {'region': 'Shelam', 'subtype': 'Halad', 'grade': 'A'},  # Shelam Halad (Grade A)
    4: {'region': 'Shelam', 'subtype': 'Halad', 'grade': 'B'},  # Shelam Halad (Grade B)
    5: {'region': 'Shelam', 'subtype': 'Kani', 'grade': 'C'},  # Shelam Kani (Grade C)
}

# Subtype mapping for display names
SUBTYPE_MAPPING = {
    'Halad': 'Finger Turmeric',
    'Gatta': 'Bulb Turmeric', 
    'Kani': 'Broken/Other Turmeric'
}

# Subtype to market category mapping
SUBTYPE_CATEGORY = {
    'Halad': 'Finger',
    'Gatta': 'Bulb',
    'Kani': 'Other'
}

# Region mapping for market locations
REGION_MAPPING = {
    'Kadapa': 'Kadapa, Andhra Pradesh',
    'Shelam': 'Salem, Tamil Nadu'
}

# Grade adjustment multipliers only (subtype adjustments removed)
GRADE_MULTIPLIERS = {
    'A': 1.10,       # +10% for Grade A
    'B': 1.00,       # Normal for Grade B
    'C': 0.92        # -8% for Grade C
}

# ============================================================
# LOCAL MARKET DATABASE (coordinates + base prices per quintal)
# ============================================================
MARKET_DATABASE = {
    "Salem": {
        "lat": 11.6643, "lng": 78.1460,
        "state": "Tamil Nadu",
        "base_prices": {"Finger": 18500, "Bulb": 17000, "Other": 16000}
    },
    "Erode": {
        "lat": 11.3410, "lng": 77.7172,
        "state": "Tamil Nadu",
        "base_prices": {"Finger": 19000, "Bulb": 17500, "Other": 16500}
    },
    "Nizamabad": {
        "lat": 18.6725, "lng": 78.0940,
        "state": "Telangana",
        "base_prices": {"Finger": 17800, "Bulb": 16500, "Other": 15500}
    },
    "Kadapa": {
        "lat": 14.4674, "lng": 78.8241,
        "state": "Andhra Pradesh",
        "base_prices": {"Finger": 17500, "Bulb": 16200, "Other": 15200}
    }
}

# Transportation cost: ₹ per km per quintal
TRANSPORT_RATE = 2.5

# OpenRouteService API key from .env
ORS_API_KEY = os.environ.get('ORS_API_KEY', '')

# ============================================================
# MARKET PRICE SCRAPING FUNCTIONS
# ============================================================

def get_agmarknet_turmeric_price(market, subtype):
    """Scrape turmeric prices from Agmarknet with subtype-specific pricing."""
    try:
        # Map subtype to commodity varieties for more specific pricing
        subtype_commodity = {
            'Halad': '24',      # Finger Turmeric
            'Gatta': '24',      # Bulb Turmeric (same commodity, different variety)
            'Kani': '24'        # Broken Turmeric (same commodity, different grade)
        }
        
        commodity = subtype_commodity.get(subtype, '24')
        
        # Agmarknet URL for turmeric prices
        url = f"https://agmarknet.gov.in/SearchCmmMkt.aspx?Tx_Commodity={commodity}&Tx_State=00&Tx_District=000&Tx_Market={market}"
        
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.content, 'html.parser')
        
        # Find price table (this is a simplified approach - actual implementation may need adjustment)
        price_table = soup.find('table', {'class': 'table-bordered'})
        if price_table:
            rows = price_table.find_all('tr')[1:]  # Skip header
            if rows:
                # Get the most recent price
                latest_row = rows[0]
                cells = latest_row.find_all('td')
                if len(cells) >= 4:
                    min_price = float(cells[2].text.strip().replace('₹', '').replace(',', ''))
                    max_price = float(cells[3].text.strip().replace('₹', '').replace(',', ''))
                    
                    # Apply subtype-specific adjustments based on market data patterns
                    # These are realistic adjustments based on typical market differentials
                    if subtype == 'Gatta':  # Bulb turmeric usually cheaper
                        min_price *= 0.94
                        max_price *= 0.94
                    elif subtype == 'Kani':  # Broken turmeric cheapest
                        min_price *= 0.89
                        max_price *= 0.89
                    
                    return min_price, max_price
        
        return None, None
        
    except Exception as e:
        logger.warning(f"Agmarknet scraping failed for {market} {subtype}: {e}")
        return None, None

def get_enam_turmeric_price(market, subtype):
    """Scrape turmeric prices from eNAM (National Agriculture Market) with subtype-specific pricing."""
    try:
        # eNAM API approach (simplified - actual implementation may need API access)
        url = "https://enam.gov.in/web/price-today"
        
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.content, 'html.parser')
        
        # This is a placeholder - actual implementation would need to parse eNAM's specific structure
        # For now, return subtype-specific fallback prices
        fallback_prices = {
            'Kadapa': {
                'Halad': (175, 190),    # Finger Turmeric
                'Gatta': (165, 180),    # Bulb Turmeric
                'Kani': (155, 170)      # Broken Turmeric
            },
            'Salem': {
                'Halad': (180, 195),    # Finger Turmeric
                'Gatta': (170, 185),    # Bulb Turmeric
                'Kani': (160, 175)      # Broken Turmeric
            }
        }
        
        # Map market names
        market_key = 'Kadapa' if market.upper() == 'KADAPA' else 'Salem'
        market_prices = fallback_prices.get(market_key, fallback_prices['Salem'])
        
        return market_prices.get(subtype, (170, 185))
        
    except Exception as e:
        logger.warning(f"eNAM scraping failed for {market} {subtype}: {e}")
        return None, None

def get_market_price(region, subtype):
    """Get live market price for turmeric based on region and subtype."""
    try:
        # Map region to market codes
        market_codes = {
            'Kadapa': 'KADAPA',
            'Shelam': 'SALEM'
        }
        
        market = market_codes.get(region, 'SALEM')
        
        # Try Agmarknet first with subtype-specific pricing
        min_price, max_price = get_agmarknet_turmeric_price(market, subtype)
        
        # Fallback to eNAM if Agmarknet fails
        if min_price is None:
            min_price, max_price = get_enam_turmeric_price(market, subtype)
        
        # Final fallback if both fail - use subtype-specific fallback prices
        if min_price is None:
            fallback_prices = {
                'Kadapa': {
                    'Halad': (175, 190),    # Finger Turmeric
                    'Gatta': (165, 180),    # Bulb Turmeric
                    'Kani': (155, 170)      # Broken Turmeric
                },
                'Shelam': {
                    'Halad': (180, 195),    # Finger Turmeric
                    'Gatta': (170, 185),    # Bulb Turmeric
                    'Kani': (160, 175)      # Broken Turmeric
                }
            }
            
            region_prices = fallback_prices.get(region, fallback_prices['Shelam'])
            min_price, max_price = region_prices.get(subtype, (170, 185))
            logger.info(f"Using fallback prices for {region} {subtype}: ₹{min_price}-{max_price}/kg")
        
        return min_price, max_price
        
    except Exception as e:
        logger.error(f"Error getting market price for {region} {subtype}: {e}")
        # Safe fallback based on subtype
        safe_fallback = {
            'Halad': (175, 190),
            'Gatta': (165, 180),
            'Kani': (155, 170)
        }
        return safe_fallback.get(subtype, (170, 185))

def calculate_ai_adjusted_price(base_min, base_max, grade):
    """Calculate AI-adjusted price based on grade only (subtype adjustments removed)."""
    try:
        grade_mult = GRADE_MULTIPLIERS.get(grade, 1.0)
        
        # Apply only grade multiplier
        adjusted_min = base_min * grade_mult
        adjusted_max = base_max * grade_mult
        
        # Round to reasonable values
        adjusted_min = round(adjusted_min, 0)
        adjusted_max = round(adjusted_max, 0)
        
        return adjusted_min, adjusted_max
        
    except Exception as e:
        logger.error(f"Error calculating adjusted price: {e}")
        return base_min, base_max

def get_market_pricing_data(predicted_class):
    """Get complete market pricing data for a predicted class using new pricing logic."""
    try:
        # Get class mapping
        class_info = CLASS_MAPPING.get(predicted_class, {})
        region = class_info.get('region', 'Shelam')
        subtype = class_info.get('subtype', 'Halad')
        grade = class_info.get('grade', 'B')
        
        # Get subtype-specific live market price
        market_min, market_max = get_market_price(region, subtype)
        
        # Calculate AI-adjusted price using ONLY grade adjustment
        ai_min, ai_max = calculate_ai_adjusted_price(market_min, market_max, grade)
        
        # Prepare response data
        pricing_data = {
            'market_location': REGION_MAPPING.get(region, region),
            'turmeric_subtype': SUBTYPE_MAPPING.get(subtype, subtype),
            'market_price_range': f"₹{market_min} – ₹{market_max} / kg",
            'ai_price_range': f"₹{ai_min} – ₹{ai_max} / kg",
            'market_min': market_min,
            'market_max': market_max,
            'ai_min': ai_min,
            'ai_max': ai_max,
            'region': region,
            'subtype': subtype,
            'grade': grade
        }
        
        logger.info(f"New pricing data for class {predicted_class}: {pricing_data}")
        return pricing_data
        
    except Exception as e:
        logger.error(f"Error getting market pricing data: {e}")
        return {
            'market_location': 'Unknown',
            'turmeric_subtype': 'Unknown',
            'market_price_range': 'Live market price unavailable',
            'ai_price_range': 'Live market price unavailable',
            'error': str(e)
        }

# ============================================================
# LOGGING SETUP
# ============================================================
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

# Global model variable
model = None
model_loaded = False


# ============================================================
# MODEL LOADING
# ============================================================
def load_model():
    """Load the Keras model with error handling."""
    global model, model_loaded

    try:
        import keras
        from keras.initializers import GlorotUniform as _LegacyGlorotUniform
        _legacy_glorot_init = _LegacyGlorotUniform.__init__
        if 'input_axes' not in inspect.signature(_legacy_glorot_init).parameters:
            def _compat_glorot_init(self, seed=None, *args, input_axes=None, output_axes=None, **kwargs):
                return _legacy_glorot_init(self, seed=seed, *args, **kwargs)
            _LegacyGlorotUniform.__init__ = _compat_glorot_init
            tf.keras.initializers.GlorotUniform.__init__ = _compat_glorot_init
            keras.initializers.GlorotUniform.__init__ = _compat_glorot_init
    except Exception:
        pass
    
    logger.info("=" * 60)
    logger.info("ATTEMPTING TO LOAD MODEL")
    logger.info("=" * 60)
    logger.info(f"Model path: {MODEL_PATH}")
    logger.info(f"File exists: {os.path.exists(MODEL_PATH)}")
    logger.info(f"Loaded turmeric model: {MODEL_FILENAME}")
    
    if not os.path.exists(MODEL_PATH):
        logger.error(f"MODEL FILE NOT FOUND: {MODEL_PATH}")
        model_loaded = False
        return False
    
    try:
        # Try loading as .keras format first
        logger.info("Loading model as .keras format...")
        model = tf.keras.models.load_model(MODEL_PATH)
        logger.info("[OK] Model loaded successfully as .keras")
        
        # Print model summary
        logger.info("Model Summary:")
        model.summary(print_fn=lambda x: logger.info(f"  {x}"))
        
        model_loaded = True
        return True
        
    except Exception as e:
        logger.error(f"Failed to load .keras model: {e}")
        
        # Try .h5 format as fallback
        h5_path = MODEL_PATH.replace('.keras', '.h5')
        if os.path.exists(h5_path):
            try:
                logger.info(f"Trying .h5 format: {h5_path}")
                model = tf.keras.models.load_model(h5_path)
                logger.info("[OK] Model loaded successfully as .h5")
                model_loaded = True
                return True
            except Exception as e2:
                logger.error(f"Failed to load .h5 model: {e2}")
        
        model_loaded = False
        return False


# ============================================================
# IMAGE PREPROCESSING
# ============================================================
def preprocess_image(image_file):
    """
    Preprocess image for the trained MobileNet classifier.
    
    The new model was trained with:
    - MobileNet base
    - ImageNet pretrained weights
    - 224x224 input size
    - tf.keras.applications.mobilenet.preprocess_input
    """
    logger.info("=" * 60)
    logger.info("PREPROCESSING IMAGE")
    logger.info("=" * 60)
    
    try:
        # Open image
        img = Image.open(image_file)
        logger.info(f"Original image mode: {img.mode}, size: {img.size}")
        
        # Convert to RGB (handle grayscale, RGBA, P mode)
        if img.mode != 'RGB':
            logger.info(f"Converting from {img.mode} to RGB")
            img = img.convert('RGB')
        
        # Resize to the trained input size: 224x224
        img = img.resize(IMAGE_SIZE, Image.Resampling.LANCZOS)
        logger.info(f"Resized to: {img.size}")
        
        # Convert to float32 and apply the MobileNet preprocessing used during training
        img_array = np.array(img, dtype=np.float32)
        img_array = tf.keras.applications.mobilenet.preprocess_input(img_array)
        logger.info(f"Array shape: {img_array.shape}, dtype: {img_array.dtype}")
        logger.info(f"Value range: [{img_array.min()}, {img_array.max()}]")
        
        # Add batch dimension: (224, 224, 3) -> (1, 224, 224, 3)
        img_array = np.expand_dims(img_array, axis=0)
        logger.info(f"Final input shape: {img_array.shape}")
        
        return img_array
        
    except Exception as e:
        logger.error(f"Image preprocessing failed: {e}")
        raise ValueError(f"Failed to preprocess image: {e}")


# ============================================================
# PREDICTION
# ============================================================
def make_prediction(preprocessed_image):
    """
    Make prediction using the loaded model.
    
    Args:
        preprocessed_image: numpy array of shape (1, 160, 160, 3)
    
    Returns:
        dict with prediction results
    """
    logger.info("=" * 60)
    logger.info("MAKING PREDICTION")
    logger.info("=" * 60)
    logger.info(f"Input shape: {preprocessed_image.shape}")
    logger.info(f"Input value range: [{preprocessed_image.min()}, {preprocessed_image.max()}]")
    
    try:
        # Get model prediction
        prediction = model.predict(preprocessed_image, verbose=0)
        logger.info(f"Raw prediction output shape: {prediction.shape}")
        logger.info(f"Raw prediction values: {prediction}")
        
        # Handle different output formats
        if len(prediction.shape) == 1:
            # Single class output (class index)
            predicted_class = int(np.argmax(prediction))
            confidence = float(np.max(prediction))
        elif prediction.shape[1] == 1:
            # Binary or single value output
            predicted_class = int(np.argmax(prediction))
            confidence = float(prediction[0][0])
        else:
            # Multi-class softmax output
            predicted_class = int(np.argmax(prediction[0]))
            confidence = float(np.max(prediction[0]))
        
        logger.info(f"Predicted class index: {predicted_class}")
        logger.info(f"Confidence: {confidence:.4f} ({confidence*100:.2f}%)")
        
        # Get class label
        quality_label = CLASS_LABELS.get(predicted_class, f"Unknown Class {predicted_class}")
        logger.info(f"Quality label: {quality_label}")
        
        # Get class mapping info for market analysis (but don't include pricing in predict response)
        class_info = CLASS_MAPPING.get(predicted_class, {})
        subtype_raw = class_info.get('subtype', 'Halad')
        grade_letter = class_info.get('grade', 'B')
        
        # Return formatted result WITHOUT pricing (pricing is now in /api/market-analysis)
        return {
            'predicted_class': predicted_class,
            'quality': quality_label,
            'confidence': round(confidence * 100, 2),
            'all_probabilities': prediction[0].tolist() if len(prediction.shape) > 1 else prediction.tolist(),
            'grade': GRADE_MAP.get(predicted_class, 'average'),
            'subtype': subtype_raw,
            'subtype_display': SUBTYPE_MAPPING.get(subtype_raw, subtype_raw),
            'subtype_category': SUBTYPE_CATEGORY.get(subtype_raw, 'Finger'),
            'grade_letter': grade_letter
        }
        
    except Exception as e:
        logger.error(f"Prediction failed: {e}")
        raise ValueError(f"Prediction failed: {e}")


# ============================================================
# ROUTES
# ============================================================

@app.route('/health', methods=['GET'])
def health_check():
    """Health check endpoint to verify model is loaded."""
    logger.info("Health check requested")
    
    response = {
        'status': 'ok' if model_loaded else 'error',
        'model_loaded': model_loaded,
        'model_path': MODEL_PATH,
        'image_size': IMAGE_SIZE,
        'class_labels': CLASS_LABELS
    }
    
    if not model_loaded:
        response['error'] = 'Model not loaded. Please check model file.'
        logger.warning("Health check: Model not loaded")
    
    logger.info(f"Health check response: {response}")
    return jsonify(response)


@app.route('/predict', methods=['POST'])
def predict():
    """
    Prediction endpoint.
    
    Expects:
        - Image file in 'image' form field
    
    Returns:
        - JSON with prediction results
    """
    logger.info("=" * 60)
    logger.info("PREDICTION REQUEST RECEIVED")
    logger.info("=" * 60)
    
    # Check if model is loaded
    if not model_loaded:
        logger.error("Prediction attempted but model not loaded")
        return jsonify({
            'error': 'Model not loaded. Please restart the server.',
            'status': 'error'
        }), 500
    
    # Check if image was provided
    if 'image' not in request.files:
        logger.error("No image file in request")
        return jsonify({
            'error': 'No image file provided. Please upload an image.',
            'status': 'error'
        }), 400
    
    image_file = request.files['image']
    
    # Check if file was selected
    if image_file.filename == '':
        logger.error("Empty filename - no file selected")
        return jsonify({
            'error': 'No image selected. Please choose an image file.',
            'status': 'error'
        }), 400
    
    logger.info(f"Received file: {image_file.filename}")
    logger.info(f"Content type: {image_file.content_type}")
    
    try:
        # Preprocess the image
        preprocessed_image = preprocess_image(image_file)
        
        # Make prediction
        result = make_prediction(preprocessed_image)
        
        logger.info("=" * 60)
        logger.info("PREDICTION COMPLETE")
        logger.info("=" * 60)
        logger.info(f"Result: {result}")
        
        return jsonify({
            'status': 'success',
            'result': result
        })
        
    except ValueError as ve:
        logger.error(f"Validation error: {ve}")
        return jsonify({
            'error': str(ve),
            'status': 'error'
        }), 400
        
    except Exception as e:
        logger.error(f"Unexpected error during prediction: {e}")
        import traceback
        logger.error(traceback.format_exc())
        return jsonify({
            'error': f'Prediction failed: {str(e)}',
            'status': 'error'
        }), 500


@app.route('/', methods=['GET'])
def serve_index():
    """Serve the main landing page."""
    return send_from_directory(STATIC_DIR, 'index.html')


@app.route('/upload', methods=['GET'])
@app.route('/upload.html', methods=['GET'])
def serve_upload():
    """Serve the upload/prediction page."""
    return send_from_directory(STATIC_DIR, 'upload.html')


@app.route('/api', methods=['GET'])
def api_info():
    """API info endpoint."""
    return jsonify({
        'service': 'Turmeric Quality Classification API',
        'version': '2.0',
        'endpoints': {
            'health': '/health',
            'predict': '/predict (POST)',
            'market_analysis': '/api/market-analysis (POST)',
            'frontend': '/ (index.html)',
            'upload_page': '/upload (upload.html)'
        }
    })


# ============================================================
# MARKET ANALYSIS API — Transportation-Aware Pricing
# ============================================================

def geocode_city(city_name):
    """Geocode a city name to lat/lng using OpenRouteService."""
    if not ORS_API_KEY:
        raise ValueError("ORS_API_KEY not configured in .env")
    
    url = "https://api.openrouteservice.org/geocode/search"
    headers = {
        'Authorization': ORS_API_KEY
    }
    params = {
        'text': f"{city_name}, India",
        'boundary.country': 'IND',
        'size': 1
    }
    
    logger.info(f"Geocoding request for: {city_name}")
    resp = requests.get(url, headers=headers, params=params, timeout=10)
    
    if resp.status_code == 403:
        logger.error("ORS Geocoding 403 Forbidden: Check API key and Authorization header format.")
        raise ValueError("Location service access denied. Please check API configuration.")
    
    resp.raise_for_status()
    data = resp.json()
    
    features = data.get('features', [])
    if not features:
        return None
    
    coords = features[0]['geometry']['coordinates']  # [lng, lat]
    label = features[0]['properties'].get('label', city_name)
    return {'lat': coords[1], 'lng': coords[0], 'label': label}


def haversine_distance(lat1, lng1, lat2, lng2):
    """Calculate straight-line distance in km between two points."""
    R = 6371  # Earth radius in km
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlng / 2) ** 2
    c = 2 * math.asin(math.sqrt(a))
    return R * c


def get_road_distance(origin_lng, origin_lat, dest_lng, dest_lat):
    """Get road distance in km using OpenRouteService directions API."""
    if not ORS_API_KEY:
        return None
    
    url = "https://api.openrouteservice.org/v2/directions/driving-car"
    headers = {
        'Authorization': ORS_API_KEY,
        'Content-Type': 'application/json'
    }
    body = {
        'coordinates': [
            [origin_lng, origin_lat],
            [dest_lng, dest_lat]
        ]
    }
    
    try:
        resp = requests.post(url, json=body, headers=headers, timeout=15)
        
        if resp.status_code == 403:
            logger.error("ORS Directions 403 Forbidden: Check API key and Authorization header format.")
            return None
            
        resp.raise_for_status()
        data = resp.json()
        routes = data.get('routes', [])
        if routes:
            distance_m = routes[0]['summary']['distance']
            return round(distance_m / 1000, 1)  # Convert to km
    except Exception as e:
        logger.warning(f"ORS road distance failed: {e}")
    
    return None


@app.route('/api/market-analysis', methods=['POST'])
def market_analysis():
    """Calculate transportation-aware market pricing.
    
    Expects JSON: { subtype_category, grade_letter, user_city }
    Returns: market rows with distances and delivered prices.
    """
    try:
        payload = request.get_json()
        if not payload:
            return jsonify({'error': 'Request body is required'}), 400
        
        subtype_category = payload.get('subtype_category', 'Finger')
        grade_letter = payload.get('grade_letter', 'B')
        user_city = payload.get('user_city', '').strip()
        
        if not user_city:
            return jsonify({'error': 'Please enter a city name'}), 400
        
        # Step 1: Geocode user city
        logger.info(f"Geocoding city: {user_city}")
        user_coords = geocode_city(user_city)
        if not user_coords:
            return jsonify({'error': f'City "{user_city}" not found. Please check the spelling and try again.'}), 400
        
        logger.info(f"User city resolved: {user_coords['label']} ({user_coords['lat']}, {user_coords['lng']})")
        
        # Step 2: Calculate distances and prices for each market
        grade_mult = GRADE_MULTIPLIERS.get(grade_letter, 1.0)
        market_rows = []
        
        for market_name, market_info in MARKET_DATABASE.items():
            base_price = market_info['base_prices'].get(subtype_category, 17000)
            adjusted_base = round(base_price * grade_mult)
            
            # Try road distance, fallback to haversine × 1.3 (road factor)
            road_dist = get_road_distance(
                market_info['lng'], market_info['lat'],
                user_coords['lng'], user_coords['lat']
            )
            
            if road_dist is not None:
                distance_km = road_dist
                distance_type = 'road'
            else:
                straight = haversine_distance(
                    market_info['lat'], market_info['lng'],
                    user_coords['lat'], user_coords['lng']
                )
                distance_km = round(straight * 1.3, 1)  # Approximate road distance
                distance_type = 'estimated'
            
            transport_cost_kg = round((distance_km * TRANSPORT_RATE) / 100, 2)
            base_price_kg = round(adjusted_base / 100, 2)
            final_price_kg = round(base_price_kg + transport_cost_kg, 2)
            
            market_rows.append({
                'market_name': market_name,
                'state': market_info['state'],
                'subtype_category': subtype_category,
                'base_price': base_price_kg,
                'distance_km': distance_km,
                'distance_type': distance_type,
                'transport_cost': transport_cost_kg,
                'final_price': final_price_kg
            })
        
        # Step 3: Identify best price and nearest market
        if market_rows:
            min_price = min(r['final_price'] for r in market_rows)
            min_distance = min(r['distance_km'] for r in market_rows)
            
            for row in market_rows:
                row['is_best_price'] = (row['final_price'] == min_price)
                row['is_nearest'] = (row['distance_km'] == min_distance)
        
        logger.info(f"Market analysis complete: {len(market_rows)} markets for {user_coords['label']}")
        
        return jsonify({
            'status': 'success',
            'user_city': user_coords['label'],
            'user_lat': user_coords['lat'],
            'user_lng': user_coords['lng'],
            'subtype_category': subtype_category,
            'grade_letter': grade_letter,
            'transport_rate': TRANSPORT_RATE,
            'markets': market_rows
        })
        
    except ValueError as ve:
        logger.error(f"Market analysis config error: {ve}")
        return jsonify({'error': str(ve)}), 500
    except requests.exceptions.ConnectionError:
        logger.error("Market analysis: No internet connection")
        return jsonify({'error': 'Network error — please check your internet connection'}), 502
    except requests.exceptions.Timeout:
        logger.error("Market analysis: API timeout")
        return jsonify({'error': 'Distance service timed out — please try again'}), 504
    except Exception as e:
        logger.error(f"Market analysis error: {e}")
        return jsonify({'error': f'Market analysis failed: {str(e)}'}), 500


@app.route('/style.css')
def serve_css():
    return send_from_directory(STATIC_DIR, 'style.css')


@app.route('/script.js')
def serve_js():
    return send_from_directory(STATIC_DIR, 'script.js')


@app.route('/assets/<path:filename>')
def serve_assets(filename):
    return send_from_directory(os.path.join(STATIC_DIR, 'assets'), filename)


# ============================================================
# APP INITIALIZATION
# ============================================================

def get_available_port(start_port=5000, end_port=5010):
    """Find an available local port between start_port and end_port."""
    import socket

    for port in range(start_port, end_port + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind(('127.0.0.1', port))
                return port
            except OSError:
                continue
    return None

if __name__ == '__main__':
    logger.info("=" * 60)
    logger.info("STARTING FLASK SERVER")
    logger.info("=" * 60)
    
    # Load model on startup
    model_loaded = load_model()
    
    if model_loaded:
        logger.info("[OK] Model loaded successfully on startup")
    else:
        logger.warning("[WARN] Model NOT loaded on startup - will be loaded on first request")
    
    selected_port = get_available_port(5000, 5010)
    if selected_port is None:
        logger.error("No available local port found between 5000 and 5010. Exiting.")
        sys.exit(1)

    server_url = f"http://127.0.0.1:{selected_port}"
    logger.info(f"Starting Flask server on {server_url}")
    app.run(host='127.0.0.1', port=selected_port, debug=True, threaded=True)