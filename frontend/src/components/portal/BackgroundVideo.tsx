import React from 'react';

export const BackgroundVideo: React.FC = () => {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none">
      <video
        autoPlay
        loop
        muted
        playsInline
        className="w-full h-full object-cover opacity-90"
        src="/bg-video.mp4"
      />
      <div className="absolute inset-0 bg-black/15" />
    </div>
  );
};
