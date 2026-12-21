import React, { useState } from 'react';
import './FileConverter.css';

const MODES = [
  { id: 'word-to-pdf', label: 'Word to PDF', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { id: 'pdf-to-word', label: 'PDF to Word', accept: '.pdf,application/pdf' },
  { id: 'compress-pdf', label: 'Compress PDF', accept: '.pdf,application/pdf' },
  { id: 'two-by-two-photo', label: '2×2 Photo to JPG', accept: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp' },
];

const PHOTO_MAX_BYTES = 500 * 1024;
const PHOTO_MIN_DIMENSION = 200;
const PHOTO_MAX_DIMENSION = 3500;

const isPhotoMode = (mode) => mode === 'two-by-two-photo';
const isPdfCompressionMode = (mode) => mode === 'compress-pdf';

const formatFileSize = (bytes) => (bytes < 1024 * 1024
  ? `${(bytes / 1024).toFixed(1)} KB`
  : `${(bytes / 1024 / 1024).toFixed(2)} MB`);

const PhotoReview = ({ file, photoInfo, converted }) => {
  if (!file || !photoInfo) return null;
  const outputSize = converted?.size || photoInfo.size;
  const sizeLabel = outputSize ? `${Math.ceil(outputSize / 1024)} KB` : 'will be compressed to ≤ 500 KB';
  const checks = [
    { state: 'pass', label: 'Image can be read', detail: `${file.type || 'image file'} · ${file.name}` },
    { state: 'pass', label: 'Dimensions accepted', detail: `${photoInfo.width} × ${photoInfo.height} px source` },
    { state: 'pass', label: 'Square output', detail: 'Rectangular images are center-cropped to 1:1' },
    { state: outputSize && outputSize <= PHOTO_MAX_BYTES ? 'pass' : 'pending', label: 'Converted file size', detail: sizeLabel },
    { state: 'review', label: 'Background', detail: 'Confirm it is plain, light-colored, and not white' },
    { state: 'review', label: 'Face coverage', detail: 'Confirm the face covers approximately 80%' },
  ];
  const attentionChecks = checks.filter((check) => check.state !== 'pass');

  return <section className="file-converter-photo-review" aria-label="Photo review"><h3>Photo review</h3><p className="file-converter-source-size">Original file size: <strong>{formatFileSize(file.size)}</strong></p><ul>{checks.map((check) => <li key={check.label}><span className={`file-converter-check file-converter-check--${check.state}`} aria-hidden="true">{check.state === 'pass' ? '✓' : check.state === 'review' ? '!' : '○'}</span><span><strong>{check.label}</strong><small>{check.detail}</small></span></li>)}</ul>{attentionChecks.length ? <div className="file-converter-photo-warning" role="status"><strong>Action needed before submission</strong><ul>{attentionChecks.map((check) => <li key={check.label}><b>{check.label}:</b> {check.detail}{check.state === 'pending' ? ' This will be checked after conversion.' : ' The checker cannot verify this automatically.'}</li>)}</ul></div> : null}</section>;
};

const getImageDimensions = (inputFile) => new Promise((resolve, reject) => {
  const imageUrl = URL.createObjectURL(inputFile);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(imageUrl);
    resolve({ width: image.naturalWidth, height: image.naturalHeight });
  };
  image.onerror = () => {
    URL.revokeObjectURL(imageUrl);
    reject(new Error('This image could not be read. Choose a JPG, JPEG, PNG, or WebP image.'));
  };
  image.src = imageUrl;
});

const validatePhoto = async (inputFile) => {
  const fileName = inputFile?.name?.toLowerCase() || '';
  const hasSupportedExtension = /\.(jpe?g|png|webp)$/.test(fileName);
  if (!inputFile || (!inputFile.type.startsWith('image/') && !hasSupportedExtension)) {
    throw new Error('Choose a JPG, JPEG, PNG, or WebP image.');
  }
  const dimensions = await getImageDimensions(inputFile);
  if (dimensions.width < PHOTO_MIN_DIMENSION || dimensions.height < PHOTO_MIN_DIMENSION) {
    throw new Error(`The image must be at least ${PHOTO_MIN_DIMENSION} × ${PHOTO_MIN_DIMENSION} pixels.`);
  }
  if (dimensions.width > PHOTO_MAX_DIMENSION || dimensions.height > PHOTO_MAX_DIMENSION) {
    throw new Error(`The image must be no larger than ${PHOTO_MAX_DIMENSION} × ${PHOTO_MAX_DIMENSION} pixels.`);
  }
  return dimensions;
};

const canvasToBlob = (canvas, quality) => new Promise((resolve) => {
  canvas.toBlob(resolve, 'image/jpeg', quality);
});

const convertPhotoToJpeg = async (inputFile, dimensions) => {
  const imageUrl = URL.createObjectURL(inputFile);
  const image = new Image();
  image.src = imageUrl;
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('The image could not be converted.'));
  });

  // Try progressively smaller square canvases and JPEG quality levels until the
  // downloadable file satisfies the 500 KB requirement.
  const scales = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4];
  const qualities = [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42];
  let bestBlob = null;
  let bestDimensions = dimensions;
  for (const scale of scales) {
    const side = Math.max(PHOTO_MIN_DIMENSION, Math.round(dimensions.width * scale));
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const context = canvas.getContext('2d');
    const sourceSide = Math.min(image.naturalWidth, image.naturalHeight);
    const sourceX = (image.naturalWidth - sourceSide) / 2;
    const sourceY = (image.naturalHeight - sourceSide) / 2;
    context.drawImage(image, sourceX, sourceY, sourceSide, sourceSide, 0, 0, side, side);
    for (const quality of qualities) {
      const blob = await canvasToBlob(canvas, quality);
      if (!blob) continue;
      bestBlob = blob;
      bestDimensions = { width: side, height: side };
      if (blob.size <= PHOTO_MAX_BYTES) {
        URL.revokeObjectURL(imageUrl);
        return { blob, dimensions: bestDimensions };
      }
    }
  }
  URL.revokeObjectURL(imageUrl);
  throw new Error(`The converted image is still larger than 500 KB (${Math.ceil((bestBlob?.size || 0) / 1024)} KB). Try a simpler image.`);
};

const fileToBase64 = async (inputFile) => {
  const bytes = new Uint8Array(await inputFile.arrayBuffer());
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return window.btoa(binary);
};

const downloadConvertedFile = (fileData, fileName, mimeType) => {
  const binary = window.atob(fileData);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const downloadUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = fileName;
  link.target = '_blank';
  link.rel = 'noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(downloadUrl);
};

const FileConverter = () => {
  const [mode, setMode] = useState('word-to-pdf');
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [photoInfo, setPhotoInfo] = useState(null);

  const selectedMode = MODES.find((item) => item.id === mode);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setFile(null);
    setStatus('idle');
    setMessage('');
    setPhotoInfo(null);
  };

  const convertFile = async (inputFile) => {
    if (isPhotoMode(mode)) {
      const dimensions = photoInfo || await validatePhoto(inputFile);
      const converted = await convertPhotoToJpeg(inputFile, dimensions);
      const fileName = `${inputFile.name.replace(/\.[^.]+$/, '') || 'photo'}-2x2.jpg`;
      const downloadUrl = URL.createObjectURL(converted.blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(downloadUrl);
      setPhotoInfo({ ...converted.dimensions, size: converted.blob.size });
      setMessage(`${fileName} is ready and downloading.`);
      return;
    }
    const response = await fetch('/api/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: mode === 'word-to-pdf' ? 'docx' : isPdfCompressionMode(mode) ? 'pdf-compress' : 'pdf',
        fileName: inputFile.name,
        fileData: await fileToBase64(inputFile),
      }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || 'The conversion service is unavailable.');
    if (!payload?.fileData) throw new Error('The conversion service returned no downloadable file.');
    downloadConvertedFile(payload.fileData, payload.fileName, payload.mimeType);
    const outputBytes = payload.fileSize || Math.ceil((payload.fileData.length * 3) / 4);
    setMessage(isPdfCompressionMode(mode)
      ? `${payload.fileName} is ready at ${formatFileSize(outputBytes)} and downloading.`
      : `${payload.fileName} is ready and downloading.`);
  };

  const handleConvert = async (event) => {
    event.preventDefault();
    if (!file) {
      setStatus('error');
      setMessage(`Choose a ${isPhotoMode(mode) ? '2×2 image' : mode === 'word-to-pdf' ? 'DOCX' : 'PDF'} file first.`);
      return;
    }
    setStatus('loading');
    setMessage('');
    try {
      await convertFile(file);
      setStatus('success');
    } catch (error) {
      setStatus('error');
      setMessage(error.message || 'The file could not be converted.');
    }
  };

  const handleFileSelect = async (event) => {
    const nextFile = event.target.files?.[0] || null;
    setFile(nextFile);
    setStatus('idle');
    setMessage('');
    setPhotoInfo(null);
    if (!nextFile || !isPhotoMode(mode)) return;
    try {
      const dimensions = await validatePhoto(nextFile);
      setPhotoInfo(dimensions);
    } catch (error) {
      setFile(null);
      setStatus('error');
      setMessage(error.message);
      event.target.value = '';
    }
  };

  const photoMode = isPhotoMode(mode);
  const compressionMode = isPdfCompressionMode(mode);
  const selectedLabel = photoMode ? '2×2 image' : mode === 'word-to-pdf' ? 'DOCX' : 'PDF';

  return (
    <main className="file-converter-page">
      <header className="file-converter-heading">
        <p className="file-converter-eyebrow">File tools</p>
        <h1>File Converter</h1>
        <p>Convert documents and prepare a 2×2 photo with the required JPG output limits.</p>
      </header>
      <div className="file-converter-tabs" role="tablist" aria-label="File conversion types">
        {MODES.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={mode === item.id} className={mode === item.id ? 'file-converter-tab file-converter-tab--active' : 'file-converter-tab'} onClick={() => handleModeChange(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <form className="file-converter-card" onSubmit={handleConvert}>
        <label className="file-converter-dropzone" htmlFor="file-converter-input">
          <span className="file-converter-icon" aria-hidden="true">⇅</span>
          <strong>{file ? file.name : `Choose a ${selectedLabel} file`}</strong>
          <span>{file ? `${formatFileSize(file.size)}${photoMode && photoInfo?.width ? ` · ${photoInfo.width} × ${photoInfo.height} px` : ''}` : 'Files are processed locally in your browser.'}</span>
        </label>
        <input id="file-converter-input" className="file-converter-input" type="file" accept={selectedMode.accept} onChange={handleFileSelect} />
        {compressionMode ? <div className="file-converter-pdf-rules" aria-label="PDF compression requirements"><strong>PDF compression target</strong><p>Creates a text-optimized PDF no larger than 1000 KB. Original formatting, images, and fonts may not be preserved.</p><p>For best results, upload a text-based PDF under 3 MB.</p></div> : null}
        {photoMode ? <div className="file-converter-photo-rules" aria-label="2×2 photo requirements"><strong>2×2 photo requirements</strong><ul><li>JPG or JPEG output, maximum 500 KB</li><li>Output is square, between 200 × 200 and 3500 × 3500 pixels</li><li>Plain, light-colored background (not white)</li><li>Face covers approximately 80% of the image</li></ul><p>Rectangular uploads are center-cropped. Background and face coverage are visual checks—confirm them before downloading.</p></div> : null}
        {photoMode ? <PhotoReview file={file} photoInfo={photoInfo} converted={status === 'success' ? photoInfo : null} /> : null}
        <button className="file-converter-submit" type="submit" disabled={status === 'loading' || (photoMode && !photoInfo)}>{status === 'loading' ? 'Converting…' : selectedMode.label}</button>
        {message ? <p className={`file-converter-message${status === 'error' ? ' file-converter-message--error' : ''}`} role={status === 'error' ? 'alert' : 'status'}>{message}</p> : null}
        {photoMode && status === 'success' && photoInfo?.size ? <p className="file-converter-photo-result" role="status">Output: {photoInfo.width} × {photoInfo.height} px · {Math.ceil(photoInfo.size / 1024)} KB JPEG. Review the background and face coverage before submitting it.</p> : null}
      </form>
      <p className="file-converter-note">Document files use this site’s private conversion endpoint. 2×2 photos are converted locally in your browser and are never uploaded.</p>
    </main>
  );
};

export default FileConverter;
