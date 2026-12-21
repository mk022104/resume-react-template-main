import React, { useEffect, useMemo, useState } from "react";
import { usePortfolioData } from '../../../context/PortfolioContext';
import './ProfileCover.css';

const ProfileCover = () => {
  const { profile } = usePortfolioData();
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const [slideIndex, setSlideIndex] = useState(0);

  const imageSet = useMemo(() => {
    const lightImages = profile.coverImagesLight || [profile.coverImageLight || profile.coverImage];
    const darkImages = profile.coverImagesDark || [profile.coverImageDark || profile.coverImage];
    return theme === 'dark' ? darkImages : lightImages;
  }, [profile, theme]);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setTheme(root.dataset.theme || 'light');
      setSlideIndex(0);
    });
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setSlideIndex(0);
    if (imageSet.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setSlideIndex((currentIndex) => (currentIndex + 1) % imageSet.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [imageSet, theme]);

  const image = imageSet[slideIndex] || profile.coverImage;

  return (
    <div className="profile-cover relative h-64 w-full overflow-hidden md:h-72">
      <img
        key={`${theme}-${slideIndex}`}
        src={image}
        alt="cover"
        className="profile-cover__image profile-cover__image--slide h-full w-full object-cover object-center"
      />
    </div>
  );
};

export default ProfileCover;
