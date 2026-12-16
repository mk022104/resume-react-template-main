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

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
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
      <form className="resume-checker-form" onSubmit={analyzeResume}>
        <div className="resume-checker-input-card">
          <label htmlFor="resume-file">Resume file</label>
          <input accept=".docx,.pdf,.txt" id="resume-file" onChange={handleFile} type="file" />
          <span className="resume-checker-hint">{fileName || 'DOCX, PDF, or TXT. Files are sent only for this analysis.'}</span>
          <label htmlFor="resume-text">Or paste resume text</label>
          <textarea id="resume-text" onChange={(event) => setResumeText(event.target.value)} placeholder="Paste resume text here…" rows="10" value={resumeText} />
        </div>
        <div className="resume-checker-input-card">
          <label htmlFor="job-description">Job description</label>
          <textarea id="job-description" onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste the target job description here…" required rows="16" value={jobDescription} />
        </div>
        <button className="resume-checker-submit" disabled={status === 'loading'} type="submit">{status === 'loading' ? 'Analyzing…' : 'Check resume match'}</button>
      </form>
      {error && <p className="resume-checker-message resume-checker-message--error" role="alert">{error}</p>}
      {result && (
        <section className="resume-checker-results" aria-live="polite">
          <div className="resume-score-card"><span>Overall match</span><strong>{result.overallScore ?? '—'}%</strong><p>{result.summary || 'Review the detailed results below.'}</p></div>
          <div className="resume-score-grid">
            {['skillsScore', 'experienceScore', 'atsScore'].map((key) => <div key={key}><span>{key.replace('Score', '')}</span><strong>{result[key] ?? '—'}%</strong></div>)}
          </div>
          <div className="resume-result-columns">
            <ResultList title="Matched skills" items={result.matchedSkills} />
            <ResultList title="Missing skills" items={result.missingSkills} />
            <ResultList title="Recommendations" items={result.recommendations} />
          </div>
        </section>
      )}
      <p className="resume-checker-disclaimer">AI-generated guidance can be incomplete. Verify recommendations and remove sensitive personal information before using third-party analysis.</p>
    </main>
  );
};

const ResultList = ({ title, items }) => (
  <section className="resume-result-card"><h2>{title}</h2>{Array.isArray(items) && items.length ? <ul>{items.map((item, index) => <li key={`${title}-${index}`}>{item}</li>)}</ul> : <p>No items returned.</p>}</section>
);

export default ResumeChecker;
