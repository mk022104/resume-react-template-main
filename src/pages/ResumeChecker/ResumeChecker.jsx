import React, { useState } from 'react';
import mammoth from 'mammoth';
import './ResumeChecker.css';

const initialResult = null;

const ResumeChecker = () => {
  const [resumeText, setResumeText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileData, setFileData] = useState('');
  const [fileMimeType, setFileMimeType] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [result, setResult] = useState(initialResult);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const readResumeFile = async (file) => {
    if (!file) return;
    setFileName(file.name);
    setError('');
    if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || file.name.toLowerCase().endsWith('.docx')) {
      const arrayBuffer = await file.arrayBuffer();
      const extracted = await mammoth.extractRawText({ arrayBuffer });
      setResumeText(extracted.value);
      setFileData('');
      setFileMimeType('');
      return;
    }
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
      setFileData(window.btoa(binary));
      setFileMimeType('application/pdf');
      setResumeText('');
      return;
    }
    if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) {
      setResumeText(await file.text());
      setFileData('');
      setFileMimeType('');
      return;
    }
    setError('Upload a DOCX, PDF, or TXT resume.');
  };

  const handleFile = (event) => readResumeFile(event.target.files?.[0]);

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    readResumeFile(event.dataTransfer.files?.[0]);
  };

  const analyzeResume = async (event) => {
    event.preventDefault();
    if ((!resumeText && !fileData) || !jobDescription.trim()) {
      setError('Add a resume and paste the job description before checking.');
      return;
    }
    setStatus('loading');
    setError('');
    try {
      const response = await fetch('/api/resume-checker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeText, fileData, fileMimeType, jobDescription }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Resume analysis failed.');
      setResult(data);
      setStatus('success');
    } catch (requestError) {
      setStatus('error');
      setError(requestError.message);
    }
  };

  return (
    <main className="resume-checker-page">
      <header className="resume-checker-heading">
        <p className="resume-checker-eyebrow">AI career tool</p>
        <h1>Resume Checker</h1>
        <p>Compare your resume with a job description and get an evidence-based match score.</p>
      </header>
      <div className="resume-checker-steps" aria-label="Resume checker steps">
        <span className="resume-checker-step resume-checker-step--active"><b>1</b> Add your resume</span>
        <span className="resume-checker-step"><b>2</b> Add the job description</span>
        <span className="resume-checker-step"><b>3</b> Review your match</span>
      </div>
      <form className="resume-checker-form" onSubmit={analyzeResume}>
        <div className="resume-checker-input-card">
          <div className="resume-checker-card-heading"><span className="resume-checker-card-number">01</span><div><h2>Upload your resume</h2><p>Use a PDF, DOCX, or TXT file.</p></div></div>
          <label className={`resume-dropzone${isDragging ? ' resume-dropzone--active' : ''}`} htmlFor="resume-file" onDragEnter={() => setIsDragging(true)} onDragLeave={() => setIsDragging(false)} onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
            <span className="resume-dropzone-icon" aria-hidden="true">↑</span>
            <strong>{fileName || 'Drop your resume here'}</strong>
            <span>{fileName ? 'Click to choose a different file' : 'or click to browse files'}</span>
          </label>
          <input accept=".docx,.pdf,.txt" className="resume-file-input" id="resume-file" onChange={handleFile} type="file" />
          <span className="resume-checker-hint">Files are sent only for this analysis.</span>
          <div className="resume-divider"><span>or paste text</span></div>
          <textarea id="resume-text" onChange={(event) => setResumeText(event.target.value)} placeholder="Paste resume text here…" rows="10" value={resumeText} />
        </div>
        <div className="resume-checker-input-card">
          <div className="resume-checker-card-heading"><span className="resume-checker-card-number">02</span><div><h2>Target job description</h2><p>Paste the role you want to match.</p></div></div>
          <textarea id="job-description" onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste the target job description here…" required rows="16" value={jobDescription} />
          <span className="resume-character-count">{jobDescription.length.toLocaleString()} characters</span>
        </div>
        <button aria-busy={status === 'loading'} className="resume-checker-submit" disabled={status === 'loading'} type="submit">{status === 'loading' ? <><span className="resume-spinner" aria-hidden="true" /> Analyzing your match…</> : <>Check resume match <span aria-hidden="true">→</span></>}</button>
      </form>
      {error && <p className="resume-checker-message resume-checker-message--error" role="alert">{error}</p>}
      {result && (
        <section className="resume-checker-results" aria-live="polite">
          <div className="resume-score-card"><div className="resume-score-ring" style={{ '--score': `${result.overallScore ?? 0}%` }}><strong>{result.overallScore ?? '—'}<small>%</small></strong></div><div><span>Overall match</span><h2>{result.overallScore >= 75 ? 'Strong match' : result.overallScore >= 50 ? 'Promising match' : 'Room to improve'}</h2><p>{result.summary || 'Review the detailed results below.'}</p></div></div>
          <div className="resume-score-grid">
            {['skillsScore', 'experienceScore', 'atsScore'].map((key) => <div key={key}><span>{key.replace('Score', '')}</span><strong>{result[key] ?? '—'}<small>%</small></strong><div className="resume-mini-bar"><i style={{ width: `${result[key] ?? 0}%` }} /></div></div>)}
          </div>
          <div className="resume-report-heading"><span>Detailed report</span><p>Use these insights to tailor your resume for this role.</p></div>
          <div className="resume-result-columns">
            <ResultList title="Matched skills" items={result.matchedSkills} />
            <ResultList title="Missing skills" items={result.missingSkills} />
            <ResultList title="Recommendations" items={result.recommendations} />
          </div>
          <div className="resume-action-grid">
            <ResultList title="Specific technology gaps" description="Technologies to learn or make more visible." items={result.technologyGaps || result.technologyMissing} />
            <ResultList title="Roles to consider" description="Potential role titles aligned to your experience." items={result.roleSuggestions} />
            <ResultList title="Responsibilities to add" description="Experience statements to consider adding when accurate." items={result.responsibilitySuggestions} />
          </div>
        </section>
      )}
      <p className="resume-checker-disclaimer">AI-generated guidance can be incomplete. Verify recommendations and remove sensitive personal information before using third-party analysis.</p>
    </main>
  );
};

const ResultList = ({ title, description, items }) => (
  <section className="resume-result-card"><h2>{title}</h2>{description && <p className="resume-result-description">{description}</p>}{Array.isArray(items) && items.length ? <ul>{items.map((item, index) => <li key={`${title}-${index}`}>{item}</li>)}</ul> : <p>No items returned.</p>}</section>
);

export default ResumeChecker;
