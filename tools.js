// List of all tools on the site. Add new tools here.
export const tools = [
  {
    id: "uv-forecast",
    name: "UV Forecast",
    description: "Check the UV index right now and for the next days, for your location or any place you search.",
    href: "uv.html",
    icon: "sun",
    keywords: ["uv", "ultraviolet", "sun", "sunburn", "sun protection", "spf", "index", "weather", "forecast", "rays"],
  },
];

export function searchTools(query) {
  const q = query.trim().toLowerCase();
  if (!q) return tools;
  const words = q.split(/\s+/);
  return tools.filter((tool) => {
    const haystack = [tool.name, tool.description, ...tool.keywords].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
