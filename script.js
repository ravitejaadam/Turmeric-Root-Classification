const fileInput = document.getElementById('fileInput');
const selectButton = document.getElementById('selectButton');
const dropzone = document.getElementById('dropzone');
const uploadCard = document.querySelector('.upload-card');
const uploadContent = document.getElementById('uploadContent');
const previewImage = document.getElementById('previewImage');
const previewBox = document.getElementById('previewBox');
const removeButton = document.getElementById('removeButton');
const analyzeButton = document.getElementById('analyzeButton');
const resultCard = document.getElementById('resultCard');
const resultShowcase = document.getElementById('resultShowcase');
const resultsSection = document.getElementById('results');
const modelStatus = document.getElementById('modelStatus');

/** Turmeric variety reference data keyed by predicted class label from the API */
const turmericInfo = {
  'Kadapa Halad (Grade A)': {
    type: 'Turmeric Finger',
    subtype: 'Halad (Normal Turmeric Finger)',
    exportedTo: 'United States, United Arab Emirates, Bangladesh, Malaysia',
    appearance:
      'Bright golden-yellow turmeric fingers with smooth texture, uniform shape, larger size, and strong aroma.',
    usage:
      'Used in premium turmeric powder production, cooking, food coloring, spice industries, and export-quality products.',
    medical:
      'Used for immunity boosting, anti-inflammatory treatment, wound healing, antioxidant activity, and Ayurvedic medicine.',
    curcumin: '4% – 6%'
  },

  'Kadapa Kani (Grade B)': {
    type: 'Broken Turmeric',
    subtype: 'Kani (Broken/Chura Type)',
    appearance:
      'Small broken turmeric pieces with irregular shape, rough texture, and medium yellow color.',
    usage:
      'Used in commercial grinding, spice blending, bulk turmeric powder manufacturing, and low-cost turmeric processing.',
    medical:
      'Used for digestive improvement, antiseptic applications, herbal medicine preparation, and immunity support.',
    curcumin: '3% – 5%'
  },

  'Shelam Gatta (Grade B)': {
    type: 'Bulb Turmeric',
    subtype: 'Gatta (Bulb Rhizome)',
    exportedTo: 'United States, Germany, United Kingdom, Singapore',
    appearance:
      'Thick bulb-shaped turmeric rhizomes with deep yellow color, rough outer texture, and strong earthy aroma.',
    usage:
      'Used in turmeric extraction industries, spice manufacturing, food industries, and coloring applications.',
    medical:
      'Used for anti-inflammatory medicines, skin care remedies, herbal treatments, and immunity enhancement.',
    curcumin: '4% – 5.5%'
  },

  'Shelam Halad (Grade A)': {
    type: 'Turmeric Finger',
    subtype: 'Halad (Normal Turmeric Finger)',
    exportedTo: 'United States, Japan, Germany, United Arab Emirates',
    appearance:
      'Premium-quality turmeric fingers with vibrant golden-yellow color, smooth surface, uniform structure, and strong aroma.',
    usage:
      'Used in export-quality turmeric products, cosmetics, food industries, and organic spice production.',
    medical:
      'Used for joint pain relief, antioxidant activity, immunity boosting, and Ayurvedic medicinal formulations.',
    curcumin: '5% – 7%'
  },

  'Shelam Halad (Grade B)': {
    type: 'Turmeric Finger',
    subtype: 'Halad (Normal Turmeric Finger)',
    appearance:
      'Medium-sized turmeric fingers with acceptable yellow color, moderate texture quality, and average appearance.',
    usage: 'Used in domestic spice markets, food preparation, and turmeric powder manufacturing.',
    medical: 'Used in herbal remedies, antibacterial treatments, and immunity-support applications.',
    curcumin: '4% – 5.5%'
  },

  'Shelam Kani (Grade C)': {
    type: 'Broken Turmeric',
    subtype: 'Kani (Broken/Chura Type)',
    appearance:
      'Small fragmented turmeric roots with dull yellow appearance, uneven texture, and lower visual quality.',
    usage:
      'Used in low-cost turmeric powder production, industrial spice blending, and bulk turmeric processing.',
    medical:
      'Used in traditional remedies, digestive treatments, antiseptic preparations, and herbal medicine production.',
    curcumin: '2% – 4%'
  }
};

let currentFile = null;
let modelLoaded = false;

// Auto-detect API URL: if served by Flask use same origin, otherwise fallback
const API_BASE_URL = (window.location.protocol === 'file:' || window.location.port === '')
  ? 'http://127.0.0.1:5000'
  : window.location.origin;
const isUploadPage = Boolean(fileInput && analyzeButton);

// Initialize: Load model when script loads
if (isUploadPage && document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', loadModel);
} else if (isUploadPage) {
  loadModel();
}

// Check backend model health on page load
async function loadModel() {
  if (!analyzeButton) return;

  try {
    console.log(`Checking backend at ${API_BASE_URL}`);
    analyzeButton.disabled = true;
    analyzeButton.textContent = 'Connecting...';
    const response = await fetch(`${API_BASE_URL}/health`);
    if (!response.ok) throw new Error(`Health check failed: ${response.status}`);
    const status = await response.json();
    if (!status.model_loaded) {
      throw new Error(status.error || 'Model failed to load on backend');
    }

    modelLoaded = true;
    alert('Backend model loaded and ready for prediction');
    analyzeButton.disabled = false;
    analyzeButton.textContent = 'Analyze';
  } catch (error) {
    console.error('Failed to connect backend:', error);
    modelLoaded = false;
    analyzeButton.disabled = false;
    analyzeButton.textContent = 'Analyze';
    setModelStatus(`Backend error: ${error.message}`, true);
  }
}

// Send the selected image to backend for prediction
async function predictImage(imageElement) {
  if (!currentFile) throw new Error('No image selected');
  
  console.log('=== FRONTEND PREDICTION REQUEST ===');
  console.log('File:', currentFile.name, currentFile.size, currentFile.type);
  
  const formData = new FormData();
  formData.append('image', currentFile);
  
  console.log('Sending to:', `${API_BASE_URL}/predict`);
  
  const response = await fetch(`${API_BASE_URL}/predict`, {
    method: 'POST',
    body: formData
  });
  
  console.log('Response status:', response.status, response.statusText);
  
  const payload = await response.json();
  console.log('Response payload:', payload);
  
  if (!response.ok) {
    throw new Error(payload.error || `HTTP ${response.status}: Prediction request failed`);
  }
  
  return payload;
}

// Convert model output to quality label
function interpretPrediction(output) {
  console.log('=== INTERPRETING PREDICTION ===');
  console.log('Output:', output);
  
  if (!output || !output.result) {
    throw new Error('Invalid response: missing result');
  }
  
  const result = output.result;
  console.log('Result:', result);
  console.log('Quality:', result.quality);
  console.log('Confidence:', result.confidence);
  
  return result;
}
if (selectButton && fileInput) {
  selectButton.addEventListener('click', () => fileInput.click());
}

function isResultsReady() {
  return resultsSection && !resultsSection.classList.contains('hidden');
}

if (removeButton) {
  removeButton.addEventListener('click', removeUploadedImage);
}

if (fileInput) {
  fileInput.addEventListener('change', handleFileSelection);
}

if (dropzone) {
  dropzone.addEventListener('dragover', handleDragOver);
  dropzone.addEventListener('dragleave', handleDragLeave);
  dropzone.addEventListener('drop', handleDrop);
}

document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', (e) => {
    const href = link.getAttribute('href');
    if (href !== '#') {
      if (href === '#results' && !isResultsReady()) {
        e.preventDefault();
        alert('Please click Analyze to generate results first.');
        return;
      }
      e.preventDefault();
      smoothScroll(href);
    }
  });
});

if (analyzeButton) {
  analyzeButton.addEventListener('click', () => {
    if (!currentFile) {
      alert('Please upload an image before analyzing.');
      return;
    }
    if (!modelLoaded) {
      // Retry health check in case backend started after page load.
      loadModel().then(() => {
        if (!modelLoaded) {
          alert('Backend model not ready. Start app.py and check /health.');
          return;
        }
        startAnalysis();
      });
      return;
    }
    startAnalysis();
  });
}

function smoothScroll(target) {
  const element = document.querySelector(target);
  if (!element) return;
  
  const targetPosition = element.offsetTop - 80;
  const startPosition = window.scrollY;
  const distance = targetPosition - startPosition;
  const duration = 1200;
  let start = null;
  
  function ease(t) {
    return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
  }
  
  window.requestAnimationFrame(function animate(timestamp) {
    if (start === null) start = timestamp;
    const progress = timestamp - start;
    const percentage = Math.min(progress / duration, 1);
    const easeValue = ease(percentage);
    
    window.scrollTo(0, startPosition + distance * easeValue);
    
    if (progress < duration) {
      window.requestAnimationFrame(animate);
    }
  });
}

function handleFileSelection(event) {
  const file = event.target.files[0];
  if (file) {
    processImageFile(file);
  }
}

function handleDragOver(event) {
  event.preventDefault();
  dropzone.classList.add('dragover');
}

function handleDragLeave() {
  dropzone.classList.remove('dragover');
}

function handleDrop(event) {
  event.preventDefault();
  dropzone.classList.remove('dragover');
  const file = event.dataTransfer.files[0];
  if (file) {
    processImageFile(file);
  }
}

function processImageFile(file) {
  if (!file.type.startsWith('image/')) {
    alert('Please upload a valid image file.');
    return;
  }

  currentFile = file;
  const reader = new FileReader();
  reader.onload = () => {
    previewImage.src = reader.result;
    previewImage.style.display = 'block';
    dropzone.classList.add('has-image');
    uploadCard.classList.add('has-image');
    uploadContent.classList.add('hidden');
    const placeholder = previewBox.querySelector('.preview-placeholder');
    if (placeholder) {
      placeholder.style.display = 'none';
    }
  };
  reader.readAsDataURL(file);
}

function removeUploadedImage() {
  currentFile = null;
  previewImage.src = '';
  previewImage.style.display = 'none';
  dropzone.classList.remove('has-image');
  uploadCard.classList.remove('has-image');
  resultsSection.classList.add('hidden');
  uploadContent.classList.remove('hidden');
  fileInput.value = '';
  const placeholder = previewBox.querySelector('.preview-placeholder');
  if (placeholder) {
    placeholder.style.display = 'block';
  }
}

function startAnalysis() {
  resultsSection.classList.remove('hidden');
  analyzeButton.disabled = true;
  analyzeButton.textContent = 'Analyzing & fetching prices...';
  resultCard.innerHTML = generateSkeletonMarkup();
  if (resultShowcase) {
    resultShowcase.classList.remove('result-showcase--visible');
  }

  window.setTimeout(async () => {
    try {
      console.log('=== STARTING ANALYSIS ===');
      console.log('Current file:', currentFile?.name);
      
      const prediction = await predictImage(previewImage);
      console.log('Prediction received:', prediction);
      
      const result = interpretPrediction(prediction);
      displayResult(result);
    } catch (error) {
      console.error('=== PREDICTION ERROR ===');
      console.error('Error:', error.message);
      console.error('Stack:', error.stack);
      
      resultCard.innerHTML = `
        <div class="result-error-card">
          <p class="result-error-title">Analysis failed</p>
          <strong class="result-error-msg">${escapeHtml(error.message)}</strong>
          <span class="badge badge-poor">Error</span>
          <p class="result-error-hint">Check the backend terminal and ensure app.py is running on port 5000.</p>
        </div>
      `;
      if (resultShowcase) {
        resultShowcase.classList.add('result-showcase--visible');
      }
    }

    analyzeButton.disabled = false;
    analyzeButton.textContent = 'Analyze';
    smoothScroll('#results');
  }, 1900);
}

function generateSkeletonMarkup() {
  return `
    <div class="result-skeleton-grid">
      <div class="skeleton skeleton-title"></div>
      <div class="skeleton skeleton-text"></div>
      <div class="skeleton skeleton-badge"></div>
      <div class="skeleton skeleton-tiles">
        <span class="skeleton skeleton-tile"></span>
        <span class="skeleton skeleton-tile"></span>
        <span class="skeleton skeleton-tile"></span>
        <span class="skeleton skeleton-tile"></span>
      </div>
    </div>
  `;
}

function setModelStatus(message, isError = false) {
  if (!modelStatus) return;
  modelStatus.textContent = message;
  modelStatus.style.color = isError ? '#7f1d1d' : '';
}

function escapeHtml(text) {
  if (text == null) return '';
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}

function escapeAttr(text) {
  if (text == null) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Right column: uploaded preview only (no prediction badge) */
function renderResultPreviewImage(thumbSrc) {
  if (!thumbSrc) {
    return `
      <div class="result-hero__preview">
        <div class="result-hero__preview-frame result-hero__preview-frame--empty" aria-hidden="true"></div>
      </div>`;
  }
  return `
    <div class="result-hero__preview">
      <div class="result-hero__preview-frame">
        <img class="result-hero__preview-img" src="${escapeAttr(thumbSrc)}" alt="Uploaded sample analyzed for this prediction" decoding="async" />
      </div>
    </div>`;
}

function renderInfoTile(icon, label, bodyHtml, variantClass = '') {
  return `
    <article class="info-tile ${variantClass}">
      <div class="info-tile__head">
        <span class="info-tile__icon" aria-hidden="true">${icon}</span>
        <h4 class="info-tile__label">${label}</h4>
      </div>
      <p class="info-tile__body">${bodyHtml}</p>
    </article>
  `;
}

function renderTurmericDetailCard(predictedClass, info, pricing, thumbSrc) {
  const hasExport = Boolean(info && info.exportedTo);
  const hasPricing = Boolean(pricing && pricing.market_location);

  const tiles = [
    renderInfoTile('🌿', 'Type', escapeHtml(info.type)),
    renderInfoTile('📋', 'Subtype', escapeHtml(info.subtype)),
    ...(hasExport
      ? [renderInfoTile('🌍', 'Exported To', escapeHtml(info.exportedTo), 'info-tile--accent')]
      : []),
    ...(hasPricing
      ? [
          renderInfoTile('📍', 'Market Location', escapeHtml(pricing.market_location), 'info-tile--accent'),
          renderInfoTile('💰', 'Live Market Price', escapeHtml(pricing.market_price_range), 'info-tile--price'),
          renderInfoTile('🤖', 'AI Estimated Price', escapeHtml(pricing.ai_price_range), 'info-tile--ai-price')
        ]
      : []),
    renderInfoTile('👁️', 'Appearance', escapeHtml(info.appearance)),
    renderInfoTile('🍳', 'Usage', escapeHtml(info.usage)),
    renderInfoTile('⚕️', 'Medical Usage', escapeHtml(info.medical)),
    renderInfoTile('🧪', 'Approx. Curcumin Content', `<span class="curcumin-value">${escapeHtml(info.curcumin)}</span>`)
  ];

  return `
    <div class="result-detail-inner">
      <header class="result-hero">
        <div class="result-hero__left">
          <div class="result-hero__top">
            <span class="result-hero__eyebrow">Predicted class</span>
          </div>
          <h3 class="result-hero__title">${escapeHtml(predictedClass)}</h3>
        </div>
        ${renderResultPreviewImage(thumbSrc)}
      </header>
      <div class="info-grid">
        ${tiles.join('')}
      </div>
    </div>
  `;
}

function renderUnknownClassCard(predictedClass, pricing, thumbSrc) {
  const hasPricing = Boolean(pricing && pricing.market_location);
  
  let pricingTiles = [];
  if (hasPricing) {
    pricingTiles = [
      renderInfoTile('📍', 'Market Location', escapeHtml(pricing.market_location), 'info-tile--accent'),
      renderInfoTile('💰', 'Live Market Price', escapeHtml(pricing.market_price_range), 'info-tile--price'),
      renderInfoTile('🤖', 'AI Estimated Price', escapeHtml(pricing.ai_price_range), 'info-tile--ai-price')
    ];
  }

  return `
    <div class="result-detail-inner">
      <header class="result-hero">
        <div class="result-hero__left">
          <div class="result-hero__top">
            <span class="result-hero__eyebrow">Predicted class</span>
          </div>
          <h3 class="result-hero__title">${escapeHtml(predictedClass)}</h3>
          <p class="result-hero__sub result-hero__sub--muted">
            No extended reference profile is available for this label yet. The model output is shown above.
          </p>
        </div>
        ${renderResultPreviewImage(thumbSrc)}
      </header>
      ${pricingTiles.length > 0 ? `
        <div class="info-grid">
          ${pricingTiles.join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function displayResult(result) {
  const predictedClass = result.quality;
  const info = turmericInfo[predictedClass];
  const pricing = result.pricing || {};
  const thumbSrc = previewImage && previewImage.src ? previewImage.src : '';

  resultCard.innerHTML = info
    ? renderTurmericDetailCard(predictedClass, info, pricing, thumbSrc)
    : renderUnknownClassCard(predictedClass, pricing, thumbSrc);

  requestAnimationFrame(() => {
    if (resultShowcase) {
      resultShowcase.classList.add('result-showcase--visible');
    }
  });
}
