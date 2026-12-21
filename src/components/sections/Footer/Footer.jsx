import React, { useEffect, useState } from 'react';
import { FaFacebookF, FaGithub, FaInstagram, FaLinkedinIn } from 'react-icons/fa';
import { Link } from 'react-router-dom';
import './Footer.css';
import { usePortfolioData } from '../../../context/PortfolioContext';

const today = new Date().toDateString();
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const formatTime = (date) =>
  date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

const LiveClock = () => {
  const [time, setTime] = useState(() => formatTime(new Date()));

  useEffect(() => {
    const timer = setInterval(() => {
      setTime((currentTime) => {
        const nextTime = formatTime(new Date());
        return nextTime === currentTime ? currentTime : nextTime;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return <span className="footer-clock__value">{time}</span>;
};

const Footer = () => {
  const { footer, profile, social } = usePortfolioData();
  const icons = {
    facebook: <FaFacebookF aria-hidden="true" />,
    github: <FaGithub aria-hidden="true" />,
    linkedin: <FaLinkedinIn aria-hidden="true" />,
    instagram: <FaInstagram aria-hidden="true" />,
  };

  return (
    <footer className="site-footer" aria-label="Site footer">
      <div className="site-footer__content mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="footer-intro">
          <span className="footer-mark" aria-hidden="true">MG</span>
          <div>
            <p className="footer-name">{profile.name}</p>
            <p className="footer-credit">{footer.credit}</p>
          </div>
        </div>

        <div className="footer-actions">
          <div className="footer-socials" aria-label="Social profiles">
            {social.map((item) => (
              <a
                key={item.id}
                className="footer-social-link"
                href={item.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Visit ${item.name} profile`}
              >
                {icons[item.icon]}
              </a>
            ))}
          </div>
          <Link className="footer-contact-link" to="/contact">
            Let’s connect <span aria-hidden="true">↗</span>
          </Link>
          <p className="footer-clock" title={`${today} · ${timeZone}`}>
            <span className="footer-clock__dot" aria-hidden="true" />
            <span className="sr-only">Local time: </span>
            <LiveClock />
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
