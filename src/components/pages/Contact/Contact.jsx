import React, { useRef, useState, useEffect } from 'react';
import emailjs from '@emailjs/browser';
import PhoneInput, { isPossiblePhoneNumber } from 'react-phone-number-input';
import { ToastContainer, toast } from 'react-toastify';
import 'react-phone-number-input/style.css';
import 'react-toastify/dist/ReactToastify.css';
import './contact.css';
import { trackPortfolioEvent } from '../../Analytics/plausibleAnalyticsUtils';
import { usePortfolioData } from '../../../context/PortfolioContext';
import { FaEnvelope, FaTag, FaUser } from 'react-icons/fa';
import { CONTACT_MAX_CHARACTERS } from '../../../constants';
import { enableAdminPush, notifyAdminPush } from '../../../services/pushNotifications';
const Modal = ({ isOpen, onClose, children }) => {
  if (!isOpen) return null;

  return (
    <div className="contact-modal-backdrop">
      <div
        className="contact-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-success-title"
      >
        <button
          onClick={onClose}
          className="contact-modal-close"
          aria-label="Dismiss success message"
        >
          &times;
        </button>
        {children}
      </div>
    </div>
  );
};

const Contact = () => {
  const { contact } = usePortfolioData();
  const [input, setInput] = useState('');
  const [phoneNumber, setPhoneNumber] = useState();
  const [phoneNumberError, setPhoneNumberError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [pushToken, setPushToken] = useState('');
  const [pushStatus, setPushStatus] = useState('');
  const [email, setEmail] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [otp, setOtp] = useState('');
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpStatus, setOtpStatus] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const isPushSetupMode =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('push-setup');

  const maxCharacters = CONTACT_MAX_CHARACTERS;
  const getPhoneNumberError = (value) =>
    value && !isPossiblePhoneNumber(value)
      ? 'This number has an invalid length for the selected country.'
      : '';
  const handlePhoneNumberChange = (value) => {
    setPhoneNumber(value);
    setPhoneNumberError(getPhoneNumberError(value));
  };
  const handleCloseModal = () => {
    setIsModalOpen(!isModalOpen);
  };
  const inputHandler = (e) => {
    setInput(e.target.value);
  };
  const form = useRef();
  const useFocus = useRef(null);
  const focusInput = () => {
    useFocus.current?.focus();
  };
  useEffect(() => {
    focusInput(); //focus onload the page.
  }, []);

  useEffect(() => {
    if (!resendSeconds) return undefined;
    const timer = window.setInterval(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  const requestOtp = async () => {
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      toast.error('Please enter a valid email address first.');
      return;
    }
    if (resendSeconds) return;
    setOtpBusy(true);
    setOtpStatus('');
    try {
      const response = await fetch('/api/email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', email }),
      });
      const data = await readJsonResponse(response);
      if (!response.ok) throw new Error(data.error || 'Could not send the verification code.');
      setOtp('');
      setResendSeconds(data.resendAfter || 60);
      setOtpStatus(`A 6-digit code was sent to ${email}.`);
      setIsOtpModalOpen(true);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtp = async (event) => {
    event.preventDefault();
    setOtpBusy(true);
    setOtpStatus('');
    try {
      const response = await fetch('/api/email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', email, otp }),
      });
      const data = await readJsonResponse(response);
      if (!response.ok) throw new Error(data.error || 'That code could not be verified.');
      setEmailVerified(true);
      setIsOtpModalOpen(false);
      setOtpStatus('Email verified. Continue with the rest of the form.');
      window.setTimeout(() => document.getElementById('contact-phone')?.focus(), 0);
    } catch (error) {
      setOtpStatus(error.message);
    } finally {
      setOtpBusy(false);
    }
  };

  const readJsonResponse = async (response) => {
    const responseText = await response.text();
    try {
      return responseText ? JSON.parse(responseText) : {};
    } catch (error) {
      throw new Error(`Email verification server returned an invalid response (${response.status}).`);
    }
  };

  const handleEmailChange = (event) => {
    setEmail(event.target.value);
    setEmailVerified(false);
    setOtpStatus('');
  };

  const sendEmail = async (e) => {
    e.preventDefault();
    if (!emailVerified) {
      await requestOtp();
      return;
    }
    const phoneError = getPhoneNumberError(phoneNumber);
    if (!phoneNumber || phoneError) {
      setPhoneNumberError(phoneError);
      toast.error(
        'Please enter a phone number with a valid length for its country.'
      );
      return;
    }
    //Focus input onSubmit
    focusInput();
    setInput('');
    emailjs
      .sendForm(
        'service_7mcn71l',
        'template_35k6w7v',
        form.current,
        '_NtaKoGAAqdPTeVWv'
      )
      .then(
        (result) => {
          if (result) {
            void notifyAdminPush('success');
            setIsModalOpen(true);
            trackPortfolioEvent('generate_lead', {
              lead_source: 'contact_form',
              form_status: 'success',
            });
            console.log(result.text);
            setMessage('successfully sent email.');
            // toast.success("Contact successfully sent!!!",{ autoClose: false });
          }
        },
        (error) => {
          void notifyAdminPush('error');
          toast.error('Please fill contact details correctly', +error.message);
          trackPortfolioEvent('contact_form_failure', {
            error_type: error?.text ? 'email_service' : 'network_or_unknown',
          });
          setMessage('You are having errors to submit a form.' + error.message);
        }
      );
    e.target.reset();
    setPhoneNumber(undefined);
    setPhoneNumberError('');
  };
  const handleEnablePush = async () => {
    setPushStatus('Requesting notification permission…');
    try {
      await enableAdminPush(pushToken.trim());
      setPushStatus('Admin notifications enabled on this browser.');
    } catch (error) {
      setPushStatus(error.message || 'Could not enable notifications.');
    }
  };
  const numberofCharacters = maxCharacters - input.length;
  const hasInvalidPhoneNumberLength = Boolean(phoneNumberError);
  return (
    <section className="contact-section">
        {isPushSetupMode && (
          <aside className="contact-push-setup" aria-label="Admin push notification setup">
            <p className="contact-eyebrow">Admin notification setup</p>
            <p>Enable browser alerts for new contact submissions and delivery errors on this device.</p>
            <div className="contact-push-controls">
              <input
                type="password"
                value={pushToken}
                onChange={(event) => setPushToken(event.target.value)}
                placeholder="Push setup token"
                aria-label="Push setup token"
              />
              <button type="button" onClick={handleEnablePush}>Enable notifications</button>
            </div>
            {pushStatus && <p role="status">{pushStatus}</p>}
          </aside>
        )}
        <form
          className="contact-form"
          ref={form}
          onSubmit={sendEmail}
          id="create-course-form"
        >
          <div className="contact-form-heading">
            <p className="contact-eyebrow">{contact.eyebrow}</p>
            <h3 className="contact-title">
              {contact.title}
            </h3>
            <p className="contact-intro">
              {contact.intro}
            </p>
          </div>
          <ToastContainer />
          <div className="contact-fields">
            <div className="contact-field">
              <label htmlFor="contact-name">Name</label>
              <div className="contact-input-wrap">
                <FaUser className="contact-input-icon" aria-hidden="true" />
                <input
                  id="contact-name"
                  type="text"
                  ref={useFocus}
                  name="name"
                  maxLength="30"
                  placeholder="Your Name"
                  required
                  disabled={!emailVerified}
                  className="contact-control contact-control--icon"
                />
              </div>
            </div>
            <div className="contact-field">
              <label htmlFor="contact-email">Email</label>
              <div className="contact-input-wrap">
                <FaEnvelope className="contact-input-icon" aria-hidden="true" />
                <input
                  id="contact-email"
                  type="email"
                  required
                  name="email"
                  placeholder="Your Email"
                  value={email}
                  onChange={handleEmailChange}
                  className="contact-control contact-control--icon"
                />
              </div>
              <div className="contact-email-verification-row">
                <span className={emailVerified ? 'contact-verified' : 'contact-unverified'}>
                  {emailVerified ? 'Email verified' : 'Verify your email to continue'}
                </span>
                {!emailVerified && (
                  <button type="button" className="contact-verify-button" onClick={requestOtp} disabled={otpBusy || resendSeconds > 0}>
                    {otpBusy ? 'Sending…' : resendSeconds ? `Resend in ${resendSeconds}s` : 'Verify email'}
                  </button>
                )}
              </div>
              {otpStatus && <p className="contact-otp-status" role="status">{otpStatus}</p>}
            </div>
            <div className="contact-field">
              <label htmlFor="contact-phone">Phone</label>
              <PhoneInput
                id="contact-phone"
                className="contact-phone-input"
                defaultCountry="US"
                international
                value={phoneNumber}
                onChange={handlePhoneNumberChange}
                disabled={!emailVerified}
                required
                placeholder="Phone Number"
                aria-label="Phone Number"
                aria-invalid={Boolean(hasInvalidPhoneNumberLength)}
                aria-describedby={
                  hasInvalidPhoneNumberLength ? 'phone-number-error' : undefined
                }
              />
              <input type="hidden" name="phone" value={phoneNumber || ''} />
              {hasInvalidPhoneNumberLength && (
                <p
                  id="phone-number-error"
                  className="contact-phone-error"
                  role="alert"
                >
                  {phoneNumberError}
                </p>
              )}
            </div>
            <div className="contact-field">
              <label htmlFor="contact-subject">Subject</label>
              <div className="contact-input-wrap">
                <FaTag className="contact-input-icon" aria-hidden="true" />
                <input
                  id="contact-subject"
                  type="text"
                  name="subject"
                  maxLength="100"
                  required
                  placeholder="Subject"
                  disabled={!emailVerified}
                  className="contact-control contact-control--icon"
                />
              </div>
            </div>
            <div className="contact-field contact-field--message">
              <label htmlFor="contact-message">Message</label>
              <textarea
                id="contact-message"
                name="message"
                required
                placeholder="Your Message"
                onChange={inputHandler}
                disabled={!emailVerified}
                rows="6"
                maxLength={maxCharacters}
                aria-describedby="contact-message-count"
                className="contact-control contact-message"
              />
              <span className="contact-character-count" id="contact-message-count">
                {numberofCharacters} characters remaining
              </span>
            </div>
            <div className="contact-submit-row">
              <button type="submit" className="contact-submit-button">
                {emailVerified ? contact.submitLabel : 'Verify email to continue'}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </form>
        <Modal isOpen={isModalOpen} onClose={handleCloseModal}>
          <div className="contact-success-icon" aria-hidden="true">
            <div className="contact-success-check" />
          </div>
          <div className="contact-success-copy">
            <p className="contact-eyebrow">Message sent</p>
            <h2 id="contact-success-title">Thank you!</h2>
            <p>{message}</p>
            <button onClick={handleCloseModal} className="contact-modal-action">
              Close
            </button>
          </div>
        </Modal>
        <Modal isOpen={isOtpModalOpen} onClose={() => setIsOtpModalOpen(false)}>
          <div className="contact-success-copy">
            <p className="contact-eyebrow">Email verification</p>
            <h2 id="contact-otp-title">Enter your code</h2>
            <p>Enter the 6-digit code sent to {email}. It expires in 5 minutes.</p>
            <form onSubmit={verifyOtp} className="contact-otp-form">
              <label htmlFor="contact-otp">Verification code</label>
              <input
                id="contact-otp"
                className="contact-control contact-otp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength="6"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                aria-label="6-digit verification code"
              />
              {otpStatus && <p className="contact-otp-status" role="alert">{otpStatus}</p>}
              <button type="submit" className="contact-modal-action" disabled={otpBusy || otp.length !== 6}>
                {otpBusy ? 'Checking…' : 'Confirm email'}
              </button>
            </form>
            <button type="button" className="contact-otp-resend" onClick={requestOtp} disabled={otpBusy || resendSeconds > 0}>
              {resendSeconds ? `Resend available in ${resendSeconds}s` : 'Resend code'}
            </button>
          </div>
        </Modal>
    </section>
  );
};

export default Contact;
