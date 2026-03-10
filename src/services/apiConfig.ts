export const getApiBaseUrl = () => {
  // Detect if running in Electron
  const isElectron = typeof window !== 'undefined' && window.process && (window.process as any).type === 'renderer' || 
                    (typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().indexOf(' electron/') > -1);
  
  if (isElectron && window.location.protocol === 'file:') {
    return 'http://localhost:3000';
  }
  return '';
};
