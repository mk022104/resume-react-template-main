import React, { useState } from 'react';
import './FileConverter.css';

const MODES = [
  { id: 'word-to-pdf', label: 'Word to PDF', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { id: 'pdf-to-word', label: 'PDF to Word', accept: '.pdf,application/pdf' },
];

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

  const selectedMode = MODES.find((item) => item.id === mode);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setFile(null);
    setStatus('idle');
    setMessage('');
  };

  const convertFile = async (inputFile) => {
    const response = await fetch('/api/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: mode === 'word-to-pdf' ? 'docx' : 'pdf',
        fileName: inputFile.name,
        fileData: await fileToBase64(inputFile),
      }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || 'The conversion service is unavailable.');
    if (!payload?.fileData) throw new Error('The conversion service returned no downloadable file.');
    downloadConvertedFile(payload.fileData, payload.fileName, payload.mimeType);
    setMessage(`${payload.fileName} is ready and downloading.`);
  };

  const handleConvert = async (event) => {
    event.preventDefault();
    if (!file) {
      setStatus('error');
      setMessage(`Choose a ${mode === 'word-to-pdf' ? 'DOCX' : 'PDF'} file first.`);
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

  return (
    <main className="file-converter-page">
      <header className="file-converter-heading">
        <p className="file-converter-eyebrow">Document tools</p>
        <h1>File Converter</h1>
        <p>Convert common Word and PDF files directly in your browser.</p>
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
          <strong>{file ? file.name : `Choose a ${mode === 'word-to-pdf' ? 'DOCX' : 'PDF'} file`}</strong>
          <span>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : 'Files are processed locally in your browser.'}</span>
        </label>
        <input id="file-converter-input" className="file-converter-input" type="file" accept={selectedMode.accept} onChange={(event) => { setFile(event.target.files?.[0] || null); setStatus('idle'); setMessage(''); }} />
        <button className="file-converter-submit" type="submit" disabled={status === 'loading'}>{status === 'loading' ? 'Converting…' : selectedMode.label}</button>
        {message ? <p className={`file-converter-message${status === 'error' ? ' file-converter-message--error' : ''}`} role={status === 'error' ? 'alert' : 'status'}>{message}</p> : null}
      </form>
      <p className="file-converter-note">Files are sent to this site’s private conversion endpoint and returned directly to your device. Uploads are limited to 3 MB.</p>
    </main>
  );
};

export default FileConverter;
