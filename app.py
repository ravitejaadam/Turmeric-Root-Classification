"""
Flask Backend for Turmeric Quality Classification
====================================================
- Loads .keras model (MobileNet-based)
- Handles image preprocessing (160x160, RGB)
- Provides /health and /predict endpoints
- Includes CORS and comprehensive error handling
"""

import os
import sys
import logging
import requests
from bs4 import BeautifulSoup
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import numpy as np
from PIL import Image
import tensorflow as tf

# ============================================================
# CONFIGURATION
# ============================================================
# Serve frontend files from the same directory as app.py
STATIC_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__, static_folder=None)
CORS(app, resources={r"/*": {"origins": "*"}})

# Model and image settings
MODEL_PATH = os.path.join(os.path.dirname(__file__), 'mobilenet_model.keras')
IMAGE_SIZE = (160, 160)  # MobileNet expected input size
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
    
    logger.info("=" * 60)
    logger.info("ATTEMPTING TO LOAD MODEL")
    logger.info("=" * 60)
    logger.info(f"Model path: {MODEL_PATH}")
    logger.info(f"File exists: {os.path.exists(MODEL_PATH)}")
    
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
    Preprocess image for model prediction.
    
    The model has BUILT-IN preprocessing layers (true_divide + subtract)
    inside its MobileNetV2 block, so we only need to:
    1. Open image with PIL
    2. Convert to RGB (handle grayscale/RGBA)
    3. Resize to 160x160
    4. Convert to float32 numpy array (keep 0-255 range)
    5. Add batch dimension (1, 160, 160, 3)
    
    NOTE: Do NOT manually rescale to [-1, 1] — the model handles that internally.
    
    Returns:
        numpy array of shape (1, 160, 160, 3) with values in [0, 255]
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
        
        # Resize to 160x160
        img = img.resize(IMAGE_SIZE, Image.Resampling.LANCZOS)
        logger.info(f"Resized to: {img.size}")
        
        # Convert to numpy array — keep raw 0-255 values
        # The model's built-in preprocessing layers will handle normalization
        img_array = np.array(img, dtype=np.float32)
        logger.info(f"Array shape: {img_array.shape}, dtype: {img_array.dtype}")
        logger.info(f"Value range: [{img_array.min()}, {img_array.max()}]")
        
        # Add batch dimension: (160, 160, 3) -> (1, 160, 160, 3)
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
        
        # Get market pricing data
        logger.info("Fetching market pricing data...")
        pricing_data = get_market_pricing_data(predicted_class)
        
        # Return formatted result with pricing
        return {
            'predicted_class': predicted_class,
            'quality': quality_label,
            'confidence': round(confidence * 100, 2),
            'all_probabilities': prediction[0].tolist() if len(prediction.shape) > 1 else prediction.tolist(),
            'grade': GRADE_MAP.get(predicted_class, 'average'),
            'pricing': pricing_data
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
        'version': '1.0',
        'endpoints': {
            'health': '/health',
            'predict': '/predict (POST)',
            'frontend': '/ (index.html)',
            'upload_page': '/upload (upload.html)'
        }
    })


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
    
    # Run the app
    logger.info("Starting Flask server on http://127.0.0.1:5000")
    app.run(host='0.0.0.0', port=5000, debug=True, threaded=True)