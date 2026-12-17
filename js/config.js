// Cesium token
window.APP_CONFIG = {
  CESIUM_ION_TOKEN: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJkODUyZDQ1NC1iNGE5LTQ0MTAtYTVkNi1jMGRhYjA2ZmJmNjUiLCJpZCI6MTc4NjU5LCJpYXQiOjE3NTcwNTA1NzF9.0reqyaQ1YiVqSPoX-8N7m7H1yUTbwjv6-1KOCwgrP8I'
};

export function setCesiumToken() {
  const token = window.APP_CONFIG?.CESIUM_ION_TOKEN;
  if (!token) {
    alert('Cesium ion のトークンがありません。有効なトークンを設定してください。');
    throw new Error('Missing Cesium ion token');
  }
  Cesium.Ion.defaultAccessToken = token;
}