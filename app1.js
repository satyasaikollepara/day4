// Helper: fetch with 5-second timeout
async function fetchWithTimeout(url, options = {}, timeout = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}


function toCamelCase(obj) {
  if (Array.isArray(obj)) return obj.map(toCamelCase);
  if (obj !== null && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj).map(([key, value]) => [
        key.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
        toCamelCase(value),
      ])
    );
  }
  return obj;
}


async function getUserProfile(userId) {

  const rawUser = await fetchWithTimeout(`/api/users/${userId}`);
  const user = toCamelCase(rawUser);

  
  const [postsResult, recommendationsResult] = await Promise.allSettled([
    fetchWithTimeout(`/api/users/${userId}/posts`),
    fetchWithTimeout(`/api/recommendations`),
  ]);

  
  if (postsResult.status === "rejected") {
    throw new Error(`Failed to fetch posts: ${postsResult.reason.message}`);
  }
  const posts = toCamelCase(postsResult.value);

  
  const recommendations =
    recommendationsResult.status === "fulfilled"
      ? toCamelCase(recommendationsResult.value)
      : null; 

  if (recommendationsResult.status === "rejected") {
    console.warn("Recommendations unavailable:", recommendationsResult.reason.message);
  }

  return {
    ...user,
    posts,
    recommendations,
  };
}