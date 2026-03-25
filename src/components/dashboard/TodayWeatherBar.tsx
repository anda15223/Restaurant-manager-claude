import { useQuery } from "@tanstack/react-query";
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Sun, Thermometer } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format, startOfDay, differenceInCalendarDays } from "date-fns";

interface DayForecast {
  date: string;
  tempMax: number;
  tempMin: number;
  rainSum: number;
  weatherCode: number;
  sunshine: number;
}

const WEATHER_CITIES = [
  { name: "Aarhus", lat: 56.15, lon: 10.21 },
  { name: "Copenhagen", lat: 55.68, lon: 12.57 },
];

const LOCATION_CITY_MAP: Record<string, string> = {
  "Gaia Aarhus": "Aarhus",
  "The Fish Bistro": "Aarhus",
  "The Fish Project Helsingor": "Copenhagen",
  "The Fish Project Zoo": "Copenhagen",
  "The Fish Project Reffen": "Copenhagen",
};

function getWeatherIcon(code: number) {
  if (code === 0 || code === 1) return Sun;
  if (code === 2) return CloudSun;
  if (code === 3) return Cloud;
  if (code >= 45 && code <= 48) return CloudFog;
  if (code >= 51 && code <= 67) return CloudRain;
  if (code >= 71 && code <= 77) return CloudSnow;
  if (code >= 80 && code <= 82) return CloudRain;
  if (code >= 85 && code <= 86) return CloudSnow;
  if (code >= 95) return CloudLightning;
  return Cloud;
}

function getWeatherLabel(code: number) {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code >= 45 && code <= 48) return "Fog";
  if (code >= 51 && code <= 55) return "Drizzle";
  if (code >= 61 && code <= 65) return "Rain";
  if (code >= 71 && code <= 75) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code >= 95) return "Thunder";
  return "—";
}

async function fetchForecast(lat: number, lon: number): Promise<DayForecast[]> {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weathercode,sunshine_duration&timezone=Europe/Copenhagen&forecast_days=5`
  );
  if (!res.ok) throw new Error("Failed to fetch weather");
  const data = await res.json();
  return data.daily.time.map((date: string, i: number) => ({
    date,
    tempMax: Math.round(data.daily.temperature_2m_max[i]),
    tempMin: Math.round(data.daily.temperature_2m_min[i]),
    rainSum: Math.round(data.daily.precipitation_sum[i] * 10) / 10,
    weatherCode: data.daily.weathercode[i],
    sunshine: Math.round((data.daily.sunshine_duration[i] || 0) / 3600 * 10) / 10,
  }));
}

function LocationWeather({ name, lat, lon, selectedDate }: { name: string; lat: number; lon: number; selectedDate: Date }) {
  const { data: forecast, isLoading } = useQuery({
    queryKey: ["dashboard-weather", lat, lon],
    queryFn: () => fetchForecast(lat, lon),
    staleTime: 1000 * 60 * 30,
  });

  if (isLoading) return <Skeleton className="h-6 w-40" />;
  if (!forecast || forecast.length === 0) return null;

  // Find the forecast day matching selected date, default to today
  const dayOffset = differenceInCalendarDays(startOfDay(selectedDate), startOfDay(new Date()));
  const dayIndex = dayOffset >= 0 && dayOffset < forecast.length ? dayOffset : 0;
  const day = forecast[dayIndex];
  const WeatherIcon = getWeatherIcon(day.weatherCode);
  const isFuture = dayOffset > 0;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <div className="flex items-center gap-1.5">
        <span className="font-medium text-foreground">{name}</span>
        {isFuture && (
          <span className="text-xs text-muted-foreground">{format(selectedDate, "EEE, MMM d")}</span>
        )}
        <WeatherIcon className="h-4 w-4 text-primary" />
        <span className="text-muted-foreground">{getWeatherLabel(day.weatherCode)}</span>
      </div>
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5">
          <Sun className="h-3.5 w-3.5 text-amber-500" />
          <span className="text-sm font-bold text-foreground">{day.sunshine}h</span>
        </div>
        <div className="flex items-center gap-0.5">
          <Thermometer className="h-3 w-3 text-destructive" />
          <span className="text-foreground">{day.tempMax}°</span>
          <span className="text-muted-foreground">/{day.tempMin}°</span>
        </div>
        <div className="flex items-center gap-0.5">
          <Droplets className="h-3 w-3 text-primary" />
          <span className="text-muted-foreground">{day.rainSum}mm</span>
        </div>
      </div>
    </div>
  );
}

export function TodayWeatherBar({ selectedLocation, selectedDate }: { selectedLocation?: string; selectedDate?: Date }) {
  const cityName = selectedLocation ? LOCATION_CITY_MAP[selectedLocation] : "Aarhus";
  const city = WEATHER_CITIES.find((c) => c.name === cityName) || WEATHER_CITIES[0];

  return (
    <div className="py-2">
      <LocationWeather name={city.name} lat={city.lat} lon={city.lon} selectedDate={selectedDate || new Date()} />
    </div>
  );
}
