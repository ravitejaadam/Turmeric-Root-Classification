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

// Camera elements
const openCameraButton = document.getElementById('openCameraButton');
const closeCameraButton = document.getElementById('closeCameraButton');
const captureButton = document.getElementById('captureButton');
const cameraBox = document.getElementById('cameraBox');
const cameraVideo = document.getElementById('cameraVideo');
const cameraSelect = document.getElementById('cameraSelect');
const cameraStatus = document.getElementById('cameraStatus');
const cameraLoading = document.getElementById('cameraLoading');

let cameraStream = null;
let cameraRetryCount = 0;
const MAX_CAMERA_RETRIES = 2;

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

// Market analysis elements
const marketAnalysisSection = document.getElementById('marketAnalysis');
const cityInput = document.getElementById('cityInput');
const calcPricesBtn = document.getElementById('calcPricesBtn');
const marketTableBody = document.getElementById('marketTableBody');
const marketTableWrap = document.getElementById('marketTableWrap');
const marketLoading = document.getElementById('marketLoading');
const marketError = document.getElementById('marketError');
const marketErrorText = document.getElementById('marketErrorText');
const marketInfoStrip = document.getElementById('marketInfoStrip');
const marketCityChip = document.getElementById('marketCityChip');
const marketSubtypeChip = document.getElementById('marketSubtypeChip');
const marketGradeChip = document.getElementById('marketGradeChip');
const marketRateChip = document.getElementById('marketRateChip');
const marketLegend = document.getElementById('marketLegend');
const marketEmptyState = document.getElementById('marketEmptyState');

let currentFile = null;
let modelLoaded = false;

// Store last prediction result for market analysis
let lastPrediction = null;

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

// Camera Event Listeners
if (openCameraButton) {
  openCameraButton.addEventListener('click', openCamera);
}
if (closeCameraButton) {
  closeCameraButton.addEventListener('click', stopCamera);
}
if (captureButton) {
  captureButton.addEventListener('click', capturePhoto);
}
if (cameraSelect) {
  cameraSelect.addEventListener('change', () => {
    stopCamera();
    openCamera();
  });
}

// Camera Functions

/**
 * Enumerate and log available camera devices for debugging
 */
async function enumerateCameraDevices() {
  try {
    console.log('[Camera] Enumerating available devices...');
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter(device => device.kind === 'videoinput');
    
    console.log(`[Camera] Found ${videoDevices.length} video device(s):`);
    videoDevices.forEach((device, index) => {
      console.log(`  [${index}] ${device.label || 'Unknown Device'} (ID: ${device.deviceId})`);
    });
    
    return videoDevices;
  } catch (error) {
    console.error('[Camera] Error enumerating devices:', error);
    throw new Error('Failed to enumerate camera devices');
  }
}

/**
 * Find and prioritize camera devices (DroidCam > IP Webcam > Iriun > Default)
 */
function selectBestCamera(devices) {
  console.log('[Camera] Selecting best available camera...');
  
  // Priority order: DroidCam > IP Webcam > Iriun > Any other > First device
  const priorityPatterns = [
    { name: 'DroidCam', regex: /droidcam/i },
    { name: 'IP Webcam', regex: /ip\s*webcam/i },
    { name: 'Iriun', regex: /iriun/i },
    { name: 'External USB', regex: /usb|external|hd|logitech|razer/i },
  ];
  
  for (const priority of priorityPatterns) {
    const device = devices.find(d => priority.regex.test(d.label));
    if (device) {
      console.log(`[Camera] Selected ${priority.name}: ${device.label}`);
      return device;
    }
  }
  
  // Fallback to first available device
  if (devices.length > 0) {
    console.log(`[Camera] No priority device found, using default: ${devices[0].label || 'Camera 1'}`);
    return devices[0];
  }
  
  console.warn('[Camera] No camera devices found');
  return null;
}

/**
 * Request camera permission and get user media stream
 */
async function requestCameraStream(deviceId, retryCount = 0) {
  try {
    console.log(`[Camera] Requesting camera stream (attempt ${retryCount + 1}/${MAX_CAMERA_RETRIES + 1})...`);
    
    const constraints = {
      video: {
        ...(deviceId && { deviceId: { exact: deviceId } }),
        facingMode: 'environment', // Prefer rear camera on mobile
        width: { ideal: 1920, min: 1280 },
        height: { ideal: 1080, min: 720 },
        frameRate: { ideal: 30, min: 15 }
      },
      audio: false
    };
    
    console.log('[Camera] Constraints:', JSON.stringify(constraints, null, 2));
    
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    console.log('[Camera] Stream acquired successfully');
    console.log(`[Camera] Video dimensions: ${stream.getVideoTracks()[0].getSettings().width}x${stream.getVideoTracks()[0].getSettings().height}`);
    
    return stream;
  } catch (error) {
    console.error(`[Camera] Stream request failed (attempt ${retryCount + 1}):`, error);
    throw error;
  }
}

/**
 * Open camera with robust error handling and device selection
 */
async function openCamera() {
  try {
    console.log('[Camera] Opening camera...');
    cameraRetryCount = 0;
    cameraBox.classList.add('active');
    cameraLoading.classList.remove('hidden');
    cameraStatus.textContent = 'Initializing...';
    
    // Step 1: Check if browser supports mediaDevices
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Your browser does not support camera access. Please use Chrome, Firefox, Safari, or Edge.');
    }
    
    console.log('[Camera] Browser supports mediaDevices API');
    
    // Step 2: Enumerate available devices
    const videoDevices = await enumerateCameraDevices();
    
    if (videoDevices.length === 0) {
      throw new Error('No camera devices found. Please connect a camera and refresh the page.');
    }
    
    // Step 3: Update camera selector UI
    updateCameraSelector(videoDevices);
    
    // Step 4: Determine which device to use
    let selectedDevice = null;
    const selectedDeviceId = cameraSelect.value;
    
    if (selectedDeviceId) {
      selectedDevice = videoDevices.find(d => d.deviceId === selectedDeviceId);
      console.log('[Camera] Using user-selected device:', selectedDevice?.label);
    } else {
      selectedDevice = selectBestCamera(videoDevices);
    }
    
    if (!selectedDevice) {
      console.warn('[Camera] No suitable device selected, using first available');
      selectedDevice = videoDevices[0];
    }
    
    // Update select dropdown to reflect choice
    if (cameraSelect.value !== selectedDevice.deviceId) {
      cameraSelect.value = selectedDevice.deviceId;
    }
    
    // Step 5: Request camera stream with retry logic
    let stream = null;
    let lastError = null;
    
    for (let i = 0; i <= MAX_CAMERA_RETRIES; i++) {
      try {
        stream = await requestCameraStream(selectedDevice.deviceId, i);
        break; // Success, exit retry loop
      } catch (error) {
        lastError = error;
        cameraRetryCount = i;
        
        // If this was the exact device and it failed, try without exact deviceId
        if (i === 0 && error.name === 'OverconstrainedError') {
          console.log('[Camera] Device-specific constraint failed, retrying without exact deviceId...');
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: 'environment',
                width: { ideal: 1920, min: 1280 },
                height: { ideal: 1080, min: 720 }
              },
              audio: false
            });
            console.log('[Camera] Success without exact deviceId');
            break;
          } catch (fallbackError) {
            console.error('[Camera] Fallback also failed:', fallbackError);
            lastError = fallbackError;
          }
        }
        
        // If more retries available, wait before retrying
        if (i < MAX_CAMERA_RETRIES) {
          console.log(`[Camera] Waiting before retry (attempt ${i + 2}/${MAX_CAMERA_RETRIES + 1})...`);
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }
    }
    
    // If we still don't have a stream, handle the error
    if (!stream) {
      throw lastError || new Error('Failed to access camera after retries');
    }
    
    // Step 6: Attach stream to video element
    cameraStream = stream;
    cameraVideo.srcObject = cameraStream;
    cameraStatus.textContent = 'Camera Ready';
    
    // Wait for video metadata to be loaded
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Camera initialization timeout'));
      }, 5000);
      
      cameraVideo.onloadedmetadata = () => {
        clearTimeout(timeout);
        console.log('[Camera] Video metadata loaded');
        cameraLoading.classList.add('hidden');
        cameraStatus.textContent = 'Live Camera';
        cameraVideo.play().catch(err => {
          console.error('[Camera] Error playing video:', err);
        });
        resolve();
      };
      
      cameraVideo.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Video element error'));
      };
    });
    
  } catch (error) {
    console.error('[Camera] Fatal error during camera opening:', error);
    console.error('[Camera] Error name:', error.name);
    console.error('[Camera] Error message:', error.message);
    
    cameraLoading.classList.add('hidden');
    cameraBox.classList.remove('active');
    cameraRetryCount = 0;
    
    // Provide specific error messages based on error type
    let userMessage = '';
    
    if (error.name === 'NotAllowedError' || error.message.includes('permission')) {
      userMessage = 'Camera permission denied. Please go to your browser settings and allow camera access for this site.';
      console.log('[Camera] Permission error detected');
    } else if (error.name === 'NotFoundError' || error.message.includes('No camera')) {
      userMessage = 'No camera device found. Please connect a camera to your device.';
      console.log('[Camera] Device not found error detected');
    } else if (error.name === 'OverconstrainedError') {
      userMessage = 'Camera constraints not supported. Please try with a different camera or browser.';
      console.log('[Camera] Overconstrained error detected');
    } else if (error.message.includes('DroidCam')) {
      userMessage = 'DroidCam is not available. Please ensure DroidCam is running on your mobile device.';
      console.log('[Camera] DroidCam specific error');
    } else {
      userMessage = `Camera error: ${error.message || 'Unknown error'}. Please check your camera connection and try again.`;
    }
    
    cameraStatus.textContent = 'Connection Failed';
    alert(userMessage);
    stopCamera();
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }
  cameraVideo.srcObject = null;
  cameraBox.classList.remove('active');
}

function updateCameraSelector(devices) {
  if (devices.length <= 1) {
    cameraSelect.classList.add('hidden');
    return;
  }
  
  const currentSelection = cameraSelect.value;
  cameraSelect.innerHTML = '';
  
  // Add a default "Select Camera" option if no selection yet
  if (!currentSelection) {
    const defaultOption = document.createElement('option');
    defaultOption.value = "";
    defaultOption.text = "Select Camera";
    cameraSelect.appendChild(defaultOption);
  }

  devices.forEach((device, index) => {
    const option = document.createElement('option');
    option.value = device.deviceId;
    option.text = device.label || `Camera ${index + 1}`;
    cameraSelect.appendChild(option);
  });
  
  if (currentSelection) {
    cameraSelect.value = currentSelection;
  }
  cameraSelect.classList.remove('hidden');
}

async function capturePhoto() {
  if (!cameraStream) return;
  
  // Create a canvas to capture the frame
  const canvas = document.createElement('canvas');
  canvas.width = cameraVideo.videoWidth;
  canvas.height = cameraVideo.videoHeight;
  const ctx = canvas.getContext('2d');
  
  // Apply mirror if front camera (optional, but good for UX)
  // For rear camera, we don't mirror.
  ctx.drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);
  
  // Convert canvas to Blob
  canvas.toBlob(async (blob) => {
    const file = new File([blob], "webcam-capture.jpg", { type: "image/jpeg" });
    
    // Stop camera
    stopCamera();
    
    // Use existing process logic to update UI and set currentFile
    processImageFile(file);
    
    // Auto-scroll to analyze button
    setTimeout(() => {
      analyzeButton.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 500);
    
  }, 'image/jpeg', 0.95);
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
  lastPrediction = null;
  previewImage.src = '';
  previewImage.style.display = 'none';
  dropzone.classList.remove('has-image');
  uploadCard.classList.remove('has-image');
  resultsSection.classList.add('hidden');
  uploadContent.classList.remove('hidden');
  fileInput.value = '';
  hideMarketAnalysis();
  const placeholder = previewBox.querySelector('.preview-placeholder');
  if (placeholder) {
    placeholder.style.display = 'block';
  }
}

function startAnalysis() {
  resultsSection.classList.remove('hidden');
  analyzeButton.disabled = true;
  analyzeButton.textContent = 'Analyzing...';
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

function renderTurmericDetailCard(predictedClass, info, thumbSrc) {
  const hasExport = Boolean(info && info.exportedTo);

  const tiles = [
    renderInfoTile('🌿', 'Type', escapeHtml(info.type)),
    renderInfoTile('📋', 'Subtype', escapeHtml(info.subtype)),
    ...(hasExport
      ? [renderInfoTile('🌍', 'Exported To', escapeHtml(info.exportedTo), 'info-tile--accent')]
      : []),
    renderInfoTile('👁️', 'Appearance', escapeHtml(info.appearance)),
    renderInfoTile('🍳', 'Usage', escapeHtml(info.usage)),
    renderInfoTile('⚕️', 'Medical Usage', escapeHtml(info.medical)),
    renderInfoTile('🧪', 'Curcumin Content', `<span class="curcumin-value">${escapeHtml(info.curcumin)}</span>`)
  ];

  return `
    <div class="result-detail-inner fade-in">
      <header class="result-header">
        <img class="result-thumbnail" src="${escapeAttr(thumbSrc)}" alt="Uploaded sample" />
        <div class="result-title-area">
          <h2>${escapeHtml(predictedClass)}</h2>
        </div>
      </header>
      <div class="info-tiles-grid delay-1 fade-in">
        ${tiles.join('')}
      </div>
    </div>
  `;
}

function renderUnknownClassCard(predictedClass, thumbSrc) {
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
    </div>
  `;
}

function renderInvalidImageCard(thumbSrc) {
  return `
    <div class="result-detail-inner">
      <header class="result-hero">
        <div class="result-hero__left">
          <div class="result-hero__eyebrow result-hero__eyebrow--error">Invalid Image</div>
          <h3 class="result-hero__title result-hero__title--error">Please upload turmeric root image</h3>
          <p class="result-hero__sub result-hero__sub--error">
            The uploaded image does not appear to be a turmeric root. Please try again with a clear image of turmeric.
          </p>
        </div>
        ${renderResultPreviewImage(thumbSrc)}
      </header>
    </div>
  `;
}

function displayResult(result) {
  const predictedClass = result.quality;
  const confidence = result.confidence || 0;
  const thumbSrc = previewImage && previewImage.src ? previewImage.src : '';

  // Store prediction metadata for market analysis
  lastPrediction = {
    subtype_category: result.subtype_category || 'Finger',
    grade_letter: result.grade_letter || 'B',
    subtype_display: result.subtype_display || 'Finger Turmeric',
    quality: predictedClass
  };

  // Check if confidence is below threshold
  if (confidence < 75) {
    resultCard.innerHTML = renderInvalidImageCard(thumbSrc);
    hideMarketAnalysis();
  } else {
    const info = turmericInfo[predictedClass];

    resultCard.innerHTML = info
      ? renderTurmericDetailCard(predictedClass, info, thumbSrc)
      : renderUnknownClassCard(predictedClass, thumbSrc);

    // Show market analysis section
    showMarketAnalysis();
  }

  requestAnimationFrame(() => {
    if (resultShowcase) {
      resultShowcase.classList.add('result-showcase--visible');
    }
  });
}

// ============================================================
// MARKET PRICE ANALYSIS SYSTEM
// ============================================================

function showMarketAnalysis() {
  if (marketAnalysisSection) {
    marketAnalysisSection.classList.remove('hidden');
    // Reset state
    hideElement(marketTableWrap);
    hideElement(marketError);
    hideElement(marketLoading);
    hideElement(marketInfoStrip);
    hideElement(marketLegend);
    showElement(marketEmptyState);
    if (marketTableBody) marketTableBody.innerHTML = '';
  }
}

function hideMarketAnalysis() {
  if (marketAnalysisSection) {
    marketAnalysisSection.classList.add('hidden');
  }
}

function hideElement(el) {
  if (el) el.classList.add('hidden');
}

function showElement(el) {
  if (el) el.classList.remove('hidden');
}

async function fetchMarketAnalysis(userCity) {
  if (!lastPrediction) {
    showMarketError('No prediction available. Please analyze an image first.');
    return;
  }

  // Show loading, hide others
  showElement(marketLoading);
  hideElement(marketTableWrap);
  hideElement(marketError);
  hideElement(marketInfoStrip);
  hideElement(marketLegend);
  hideElement(marketEmptyState);
  
  if (calcPricesBtn) {
    calcPricesBtn.disabled = true;
    const btnText = calcPricesBtn.querySelector('.btn-text');
    if (btnText) btnText.textContent = 'Calculating...';
  }

  try {
    const response = await fetch(`${API_BASE_URL}/api/market-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subtype_category: lastPrediction.subtype_category,
        grade_letter: lastPrediction.grade_letter,
        user_city: userCity
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }

    renderMarketTable(data);
  } catch (error) {
    console.error('Market analysis error:', error);
    if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
      showMarketError('Network error — please check your internet connection and ensure the server is running.');
    } else {
      showMarketError(error.message);
    }
  } finally {
    hideElement(marketLoading);
    if (calcPricesBtn) {
      calcPricesBtn.disabled = false;
      const btnText = calcPricesBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'Calculate Prices';
    }
  }
}

function showMarketError(message) {
  if (marketErrorText) marketErrorText.textContent = message;
  showElement(marketError);
  hideElement(marketTableWrap);
  hideElement(marketInfoStrip);
  hideElement(marketLegend);
}

function renderMarketTable(data) {
  const markets = data.markets || [];
  if (markets.length === 0) {
    showMarketError('No market data available.');
    return;
  }

  // Update info strip
  if (marketCityChip) marketCityChip.innerHTML = `📍 <strong>${data.user_city}</strong>`;
  if (marketSubtypeChip) marketSubtypeChip.innerHTML = `🌿 <strong>${data.subtype_category}</strong>`;
  if (marketGradeChip) marketGradeChip.innerHTML = `⭐ Grade <strong>${data.grade_letter}</strong>`;
  if (marketRateChip) marketRateChip.innerHTML = `🚛 <strong>₹${(data.transport_rate / 100).toFixed(3)}</strong>/km/kg`;
  showElement(marketInfoStrip);

  // Build table rows
  let tbody = '';

  markets.forEach((m) => {
    const rowClasses = [];
    const badges = [];

    if (m.is_best_price) {
      rowClasses.push('row-best');
      badges.push('<span class="badge badge-glow-best">💰 Best Value</span>');
    } else if (m.is_nearest) {
      rowClasses.push('row-nearest');
      badges.push('<span class="badge badge-glow-nearest">📍 Nearest</span>');
    }

    const distLabel = m.distance_type === 'estimated' ? '~' : '';

    tbody += `
      <tr class="${rowClasses.join(' ')}">
        <td class="market-cell-name">
          <strong>${escapeHtml(m.market_name)}</strong>
          <br><small style="color:var(--text-muted)">${escapeHtml(m.state)}</small>
          <div style="margin-top:4px">${badges.join(' ')}</div>
        </td>
        <td>₹${m.base_price.toFixed(2)}</td>
        <td>${distLabel}${m.distance_km.toLocaleString('en-IN')} km</td>
        <td>₹${m.transport_cost.toFixed(2)}</td>
        <td class="market-cell-final">
          <strong>₹${m.final_price.toFixed(2)}</strong>
        </td>
      </tr>
    `;
  });

  if (marketTableBody) marketTableBody.innerHTML = tbody;
  
  const dashboardGrid = document.getElementById('marketTableWrap');
  if (dashboardGrid) dashboardGrid.classList.remove('hidden');
  
  showElement(marketLegend);
  hideElement(marketError);

  // Smooth scroll to table
  setTimeout(() => {
    if (marketAnalysisSection) {
      marketAnalysisSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, 200);
}

// Market analysis event listeners
if (calcPricesBtn) {
  calcPricesBtn.addEventListener('click', () => {
    const city = cityInput ? cityInput.value.trim() : '';
    if (!city) {
      showMarketError('Please enter a city name.');
      if (cityInput) cityInput.focus();
      return;
    }
    fetchMarketAnalysis(city);
  });
}

if (cityInput) {
  cityInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (calcPricesBtn) calcPricesBtn.click();
    }
  });
}
