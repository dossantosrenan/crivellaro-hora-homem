import React from 'react';

export const BackgroundVideo: React.FC = () => {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none">
      <video
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="w-full h-full object-cover opacity-100"
        src="/bg-video.mp4"
      />
      <div className="absolute inset-0 bg-black/5" />
    </div>
  );
};
