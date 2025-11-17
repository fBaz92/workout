(function () {
  async function request(url, options = {}) {
    const headers = options.headers || {};
    if (!(options.body instanceof FormData)) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
    }
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers,
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || "Richiesta non riuscita");
    }
    const contentType = response.headers.get("Content-Type") || "";
    if (contentType.includes("application/json")) {
      return response.json();
    }
    return response.text();
  }

  window.appApi = { request };
})();
