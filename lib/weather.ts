/**
 * Weather from Open-Meteo: free, no API key, fine to call from the browser.
 */

export interface DayForecast {
  dateISO: string;
  max: number;
  min: number;
  rainChance: number;
  code: number;
}

export interface Weather {
  now: { temp: number; code: number; isDay: boolean };
  days: DayForecast[];
  fetchedAt: number;
}

export async function fetchWeather(lat: number, lon: number, tz: string): Promise<Weather> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "temperature_2m,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: tz,
    forecast_days: "4",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Weather ${res.status}`);
  const json = await res.json();
  const d = json.daily;
  return {
    now: {
      temp: Math.round(json.current.temperature_2m),
      code: json.current.weather_code,
      isDay: json.current.is_day === 1,
    },
    days: (d.time as string[]).map((dateISO, i) => ({
      dateISO,
      max: Math.round(d.temperature_2m_max[i]),
      min: Math.round(d.temperature_2m_min[i]),
      rainChance: d.precipitation_probability_max[i] ?? 0,
      code: d.weather_code[i],
    })),
    fetchedAt: Date.now(),
  };
}

/** WMO weather code → a word and an emoji. */
export function describeWeather(code: number, isDay = true): { label: string; icon: string } {
  if (code === 0) return { label: "Clear", icon: isDay ? "☀️" : "🌙" };
  if (code === 1) return { label: "Mostly sunny", icon: isDay ? "🌤️" : "🌙" };
  if (code === 2) return { label: "Partly cloudy", icon: "⛅" };
  if (code === 3) return { label: "Cloudy", icon: "☁️" };
  if (code === 45 || code === 48) return { label: "Foggy", icon: "🌫️" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: "🌦️" };
  if (code >= 61 && code <= 67) return { label: "Rain", icon: "🌧️" };
  if (code >= 71 && code <= 77) return { label: "Snow", icon: "🌨️" };
  if (code >= 80 && code <= 82) return { label: "Showers", icon: "🌦️" };
  if (code >= 85 && code <= 86) return { label: "Snow showers", icon: "🌨️" };
  if (code >= 95) return { label: "Storms", icon: "⛈️" };
  return { label: "—", icon: "🌡️" };
}
