import React, { useState, useCallback } from 'react';

interface UseFileDropzoneOptions {
  onFileDrop: (filePath: string, fileName?: string) => void;
}

export const useFileDropzone = ({ onFileDrop }: UseFileDropzoneOptions) => {
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        let filePath = '';
        if (window.electron && typeof window.electron.getPathForFile === 'function') {
          try {
            filePath = window.electron.getPathForFile(file);
          } catch (err) {
            console.warn('[DROPZONE] webUtils.getPathForFile error:', err);
          }
        }
        if (!filePath) {
          filePath = (file as File & { path?: string }).path || '';
        }
        if (filePath && filePath.trim().length > 0) {
          onFileDrop(filePath, file.name);
        } else {
          console.error('[DROPZONE] Unable to determine absolute path for dropped file:', file.name);
        }
      }
    },
    [onFileDrop]
  );

  return {
    isDragging,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  };
};
