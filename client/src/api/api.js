import axios from "axios";

const API = axios.create({
  // NO /api here — routes already include /api. Set VITE_API_URL to the deployed server (no trailing slash).
  baseURL: String(import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/(api)?\/?$/, ""),
});

API.interceptors.request.use((req) => {
  // AuthContext stores token as 'nc_token' — must match exactly
  const token = localStorage.getItem("nc_token");
  if (token) req.headers.Authorization = `Bearer ${token}`;
  return req;
});

export default API;