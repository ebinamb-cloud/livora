export const validateAddressWithGoogle = async (pincode, city, district, state, country) => {
  try {
    if (!pincode || !city || !district || !state || !country) {
      return true;
    }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      console.warn('Google Maps API Key is missing. Skipping validation.');
      return true;
    }
    
    const addressQuery = `${pincode}, ${city}, ${district}, ${state}, ${country}`;
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(addressQuery)}&key=${apiKey}`;
    
    const response = await fetch(url);
    const data = await response.json();
    
    if (data.status !== 'OK' || !data.results || data.results.length === 0) {
      return false;
    }

    const formattedAddress = (data.results[0].formatted_address || '').toLowerCase();
    
    const stateMatch = formattedAddress.includes(String(state).toLowerCase());
    const cityMatch = formattedAddress.includes(String(city).toLowerCase()) || formattedAddress.includes(String(district).toLowerCase());
    
    if (!stateMatch || !cityMatch) {
       return false;
    }

    return true;
  } catch (err) {
    console.error('Google Maps API error:', err);
    return false;
  }
};


