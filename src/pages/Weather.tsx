import { useState, useEffect } from "react";
import { format, addDays, startOfWeek } from "date-fns";
import { Cloud, Droplets, Thermometer, CalendarIcon, ArrowLeft, History, Eye, Sun, CloudRain, CloudSun, CloudSnow, CloudLightning, CloudFog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";

const locations = [
  { name: "Aarhus", lat: 56.15, lon: 10.21 },
  { name: "Copenhagen", lat: 55.68, lon: 12.57 },
];

const layers = [
  { name: "Rain", overlay: "rain", icon: Droplets },
  { name: "Temperature", overlay: "temp", icon: Thermometer },
];

function buildWindyUrl(lat: number, lon: number, overlay: string, timestamp?: number) {
  let url = `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=°C&metricWind=m/s&zoom=9&overlay=${overlay}&product=ecmwf&level=surface&lat=${lat}&lon=${lon}`;
  if (timestamp) {
    url += `&timestamp=${timestamp}`;
  }
  return url;
}

interface DayForecast {
  date: string;
  dayName: string;
  tempMax: number;
  tempMin: number;
  rainSum: number;
  weatherCode: number;
  sunshine: number;
  windMax: number;
}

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
  if (code === 0) return "Clear sky";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code >= 45 && code <= 48) return "Fog";
  if (code >= 51 && code <= 55) return "Drizzle";
  if (code >= 56 && code <= 57) return "Freezing drizzle";
  if (code >= 61 && code <= 65) return "Rain";
  if (code >= 66 && code <= 67) return "Freezing rain";
  if (code >= 71 && code <= 75) return "Snow";
  if (code === 77) return "Snow grains";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  if (code === 95) return "Thunderstorm";
  if (code >= 96) return "Thunderstorm + hail";
  return "Unknown";
}

async function fetchForecast(lat: number, lon: number): Promise<DayForecast[]> {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weathercode,sunshine_duration,windspeed_10m_max&timezone=Europe/Copenhagen&forecast_days=7`
  );
  if (!res.ok) throw new Error("Failed to fetch forecast");
  const data = await res.json();
  const days: DayForecast[] = data.daily.time.map((date: string, i: number) => ({
    date,
    dayName: format(new Date(date), "EEEE"),
    tempMax: Math.round(data.daily.temperature_2m_max[i]),
    tempMin: Math.round(data.daily.temperature_2m_min[i]),
    rainSum: Math.round(data.daily.precipitation_sum[i] * 10) / 10,
    weatherCode: data.daily.weathercode[i],
    sunshine: Math.round((data.daily.sunshine_duration[i] || 0) / 3600 * 10) / 10,
    windMax: Math.round(data.daily.windspeed_10m_max[i]),
  }));
  return days;
}

export default function Weather() {
  const navigate = useNavigate();
  const [selectedLocation, setSelectedLocation] = useState(locations[0]);
  const [selectedLayer, setSelectedLayer] = useState(layers[0]);
  const [mode, setMode] = useState<"today" | "historical">("today");
  const [historicalDate, setHistoricalDate] = useState<Date>(new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);

  const { data: forecast, isLoading: forecastLoading } = useQuery({
    queryKey: ["weather-forecast", selectedLocation.lat, selectedLocation.lon],
    queryFn: () => fetchForecast(selectedLocation.lat, selectedLocation.lon),
    staleTime: 1000 * 60 * 30,
  });

  // Build timestamp for noon on the selected forecast day
  const forecastTimestamp = forecast && forecast[selectedDayIndex]
    ? new Date(forecast[selectedDayIndex].date + "T12:00:00").getTime()
    : undefined;

  const iframeUrl = buildWindyUrl(selectedLocation.lat, selectedLocation.lon, selectedLayer.overlay, forecastTimestamp);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Cloud className="h-5 w-5 text-primary" />
            <h1 className="text-lg font-bold tracking-tight">Weather Map</h1>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider mr-1">Location</span>
            {locations.map((loc) => (
              <Button
                key={loc.name}
                size="sm"
                variant={selectedLocation.name === loc.name ? "default" : "outline"}
                onClick={() => setSelectedLocation(loc)}
              >
                {loc.name}
              </Button>
            ))}
          </div>

          <div className="h-6 w-px bg-border hidden sm:block" />

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider mr-1">Layer</span>
            {layers.map((layer) => {
              const Icon = layer.icon;
              return (
                <Button
                  key={layer.name}
                  size="sm"
                  variant={selectedLayer.name === layer.name ? "default" : "outline"}
                  onClick={() => setSelectedLayer(layer)}
                  className="gap-1.5"
                >
                  <Icon className="h-3.5 w-3.5" />
                  {layer.name}
                </Button>
              );
            })}
          </div>

          <div className="h-6 w-px bg-border hidden sm:block" />

          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={mode === "today" ? "default" : "outline"}
              onClick={() => setMode("today")}
              className="gap-1.5"
            >
              <Eye className="h-3.5 w-3.5" />
              Today / Forecast
            </Button>
            <Button
              size="sm"
              variant={mode === "historical" ? "default" : "outline"}
              onClick={() => setMode("historical")}
              className="gap-1.5"
            >
              <History className="h-3.5 w-3.5" />
              Historical
            </Button>
          </div>

          {mode === "historical" && (
            <>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2">
                    <CalendarIcon className="h-3.5 w-3.5" />
                    {format(historicalDate, "PPP")}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={historicalDate}
                    onSelect={(date) => {
                      if (date) {
                        setHistoricalDate(date);
                        setCalendarOpen(false);
                      }
                    }}
                    disabled={(date) => date > new Date()}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </>
          )}
        </div>

        {/* 7-Day Forecast */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-primary" />
              7-Day Forecast — {selectedLocation.name}
              <span className="text-xs font-normal text-muted-foreground ml-auto">Click a day to update the map</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {forecastLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {Array.from({ length: 7 }).map((_, i) => (
                  <Skeleton key={i} className="h-40 rounded-lg" />
                ))}
              </div>
            ) : forecast ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {forecast.map((day, i) => {
                  const WeatherIcon = getWeatherIcon(day.weatherCode);
                  const isToday = i === 0;
                  const isSelected = i === selectedDayIndex;
                  return (
                    <button
                      key={day.date}
                      onClick={() => setSelectedDayIndex(i)}
                      className={cn(
                        "rounded-lg border p-3 text-center space-y-2 transition-all cursor-pointer",
                        isSelected
                          ? "bg-primary/10 border-primary ring-2 ring-primary/20"
                          : "bg-card hover:bg-muted/50 border-border"
                      )}
                    >
                      <p className={cn(
                        "text-xs font-semibold uppercase tracking-wide",
                        isSelected ? "text-primary" : "text-muted-foreground"
                      )}>
                        {isToday ? "Today" : day.dayName.slice(0, 3)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {format(new Date(day.date), "MMM d")}
                      </p>
                      <WeatherIcon className={cn(
                        "h-7 w-7 mx-auto",
                        day.weatherCode === 0 || day.weatherCode === 1
                          ? "text-amber-500"
                          : day.weatherCode >= 61
                            ? "text-blue-500"
                            : "text-muted-foreground"
                      )} />
                      <p className="text-[10px] text-muted-foreground leading-tight">
                        {getWeatherLabel(day.weatherCode)}
                      </p>
                      <div className="space-y-1">
                        <div className="flex items-center justify-center gap-1">
                          <Thermometer className="h-3 w-3 text-red-500" />
                          <span className="text-sm font-bold">{day.tempMax}°</span>
                          <span className="text-xs text-muted-foreground">/ {day.tempMin}°</span>
                        </div>
                        <div className="flex items-center justify-center gap-1">
                          <Droplets className="h-3 w-3 text-blue-500" />
                          <span className="text-xs">{day.rainSum} mm</span>
                        </div>
                        <div className="flex items-center justify-center gap-1">
                          <Sun className="h-3 w-3 text-amber-500" />
                          <span className="text-xs">{day.sunshine} h</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Map area */}
        {mode === "today" ? (
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <iframe
                src={iframeUrl}
                className="w-full rounded-lg"
                style={{ height: 600 }}
                frameBorder="0"
                title={`Weather map - ${selectedLocation.name} - ${selectedLayer.name}`}
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="overflow-hidden">
              <div className="bg-muted/50 px-4 py-2 border-b flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">
                  Historical — {format(historicalDate, "PPP")}
                </span>
              </div>
              <CardContent className="p-0">
                <div
                  className="w-full flex items-center justify-center bg-muted/30 text-muted-foreground rounded-b-lg"
                  style={{ height: 600 }}
                >
                  <div className="text-center space-y-2 px-6">
                    <Cloud className="h-10 w-10 mx-auto opacity-40" />
                    <p className="font-medium">Historical data not available</p>
                    <p className="text-xs max-w-xs">
                      The embedded weather provider does not support historical map data for {format(historicalDate, "PPP")}.
                      Try selecting a more recent date or use the Today / Forecast view.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="overflow-hidden">
              <div className="bg-muted/50 px-4 py-2 border-b flex items-center gap-2">
                <Eye className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">
                  Today — {format(new Date(), "PPP")}
                </span>
              </div>
              <CardContent className="p-0">
                <iframe
                  src={iframeUrl}
                  className="w-full rounded-b-lg"
                  style={{ height: 600 }}
                  frameBorder="0"
                  title={`Weather today - ${selectedLocation.name} - ${selectedLayer.name}`}
                />
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
