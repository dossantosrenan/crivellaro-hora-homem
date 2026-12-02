import React from 'react';

export const BackgroundVideo: React.FC = () => {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none">
      <video
        autoPlay
        loop
        muted
        playsInline
        className="w-full h-full object-cover opacity-65"
        src="/bg-video.mp4"
      />
      <div className="absolute inset-0 bg-[#F4F7F6]/30" />
    </div>
  );
};
