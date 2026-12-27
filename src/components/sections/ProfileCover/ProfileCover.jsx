import React, { useEffect, useMemo, useState } from "react";
import { usePortfolioData } from '../../../context/PortfolioContext';
import './ProfileCover.css';

const ProfileCover = () => {
  const { profile } = usePortfolioData();
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const [slideIndex, setSlideIndex] = useState(0);
  const [generatedImages, setGeneratedImages] = useState([]);

  const localImageSet = useMemo(() => {
    const lightImages = profile.coverImagesLight || [profile.coverImageLight || profile.coverImage];
    const darkImages = profile.coverImagesDark || [profile.coverImageDark || profile.coverImage];
    return theme === 'dark' ? darkImages : lightImages;
  }, [profile, theme]);

  const imageSet = generatedImages.length ? generatedImages : localImageSet;

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setTheme(root.dataset.theme || 'light');
      setSlideIndex(0);
      setGeneratedImages([]);
    });
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/cover-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme,
        count: 6,
        prompt: 'an elegant professional banner for a senior UI developer portfolio',
      }),
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Cover image generation failed (${response.status})`);
        return response.json();
      })
      .then((result) => {
        if (Array.isArray(result.images) && result.images.length) {
          setGeneratedImages(result.images);
          setSlideIndex(0);
        }
      })
      .catch((error) => {
        if (error.name !== 'AbortError') console.warn('Using local cover images:', error.message);
      });

    return () => controller.abort();
  }, [theme]);

  useEffect(() => {
    setSlideIndex(0);
    if (imageSet.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setSlideIndex((currentIndex) => (currentIndex + 1) % imageSet.length);
    }, 1000);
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
