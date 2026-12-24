import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/** Interactive Leaflet map displaying live delivery partner coordinates when consent is active. */
export function DeliveryMap({
  lat,
  lng,
  agentName,
}: {
  lat: number;
  lng: number;
  agentName: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current).setView([lat, lng], 15);
      const tileUrl =
        (import.meta.env.VITE_MAP_TILE_URL as string | undefined) ||
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
      L.tileLayer(tileUrl, {
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(mapRef.current);

      markerRef.current = L.circleMarker([lat, lng], {
        radius: 10,
        fillColor: "#D95D24",
        color: "#ffffff",
        weight: 3,
        fillOpacity: 1,
      })
        .addTo(mapRef.current)
        .bindPopup(`Delivery Partner: ${agentName}`);
    } else {
      mapRef.current.setView([lat, lng]);
      markerRef.current?.setLatLng([lat, lng]);
    }
  }, [lat, lng, agentName]);

  useEffect(() => {
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  return <div ref={containerRef} className="h-56 w-full rounded-xl border z-0" />;
}
