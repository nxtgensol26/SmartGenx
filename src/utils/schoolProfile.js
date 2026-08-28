import api from '../api';

const CACHE_KEY = 'sgx_school_profile';

// Single source of truth for the school's print/display identity.
// Replaces the old per-page getSchoolName() implementations that incorrectly
// read `sgx_user.schoolId` (the technical slug, e.g. "demo_school") instead
// of the real school name.
export const getSchoolProfile = () => {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; }
  catch { return {}; }
};

export const getSchoolName = () => getSchoolProfile().name || 'School';

// Writes the cache from an already-fetched /settings/school response body —
// lets callers that already made the request (e.g. App.jsx's plan-refresh
// effect) populate the cache without firing a second network call.
export const cacheSchoolProfile = (data) => {
  const profile = {
    name: data?.name || 'School',
    logo: data?.logo || '',
    address: data?.address || '',
    phone: data?.phone || '',
    email: data?.email || '',
    website: data?.website || '',
    academicYear: data?.academicYear || '',
  };
  localStorage.setItem(CACHE_KEY, JSON.stringify(profile));
  return profile;
};

export const refreshSchoolProfile = async () => {
  try {
    const r = await api.get('/settings/school');
    return cacheSchoolProfile(r.data);
  } catch {
    return getSchoolProfile();
  }
};
