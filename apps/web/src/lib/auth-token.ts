const STORAGE_KEY = "pms-bsc-access-token";

export const getAccessToken = () => {
  if (typeof window === "undefined") {
    return null;
  }
  return localStorage.getItem(STORAGE_KEY);
};

export const setAccessToken = (token: string) => {
  localStorage.setItem(STORAGE_KEY, token);
};

export const clearAccessToken = () => {
  localStorage.removeItem(STORAGE_KEY);
};
