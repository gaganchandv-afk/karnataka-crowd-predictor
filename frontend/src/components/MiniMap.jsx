import React, { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import { useThresholds } from '../context/ThresholdContext';
import { formatNumber } from '../utils/constants';

function RecenterMap({ lat, lng, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      map.setView([lat, lng], zoom, { animate: true });
    }
  }, [lat, lng, zoom, map]);
  return null;
}

export function MiniMap({
  latitude = 12.9716,
  longitude = 77.5946,
  zoom = 13,
  title = 'Karnataka Venue',
  subtitle = '',
  crowdLevel = 'MODERATE',
  crowdPercentage = null,
  predictedAttendance = null,
  capacity = null,
  heightClass = 'h-64',
}) {
  const { getLevelColor } = useThresholds();
  const lat = Number.isFinite(Number(latitude)) && Number(latitude) !== 0 ? Number(latitude) : 12.9716;
  const lng = Number.isFinite(Number(longitude)) && Number(longitude) !== 0 ? Number(longitude) : 77.5946;
  const color = getLevelColor(crowdLevel);

  return (
    <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-700/70 relative z-0`}>
      <MapContainer
        center={[lat, lng]}
        zoom={zoom}
        scrollWheelZoom={false}
        className="w-full h-full"
      >
        <RecenterMap lat={lat} lng={lng} zoom={zoom} />
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <CircleMarker
          center={[lat, lng]}
          radius={12}
          pathOptions={{
            color,
            fillColor: color,
            fillOpacity: 0.45,
            weight: 2.5,
          }}
        >
          <Popup>
            <div className="space-y-1 text-xs min-w-[160px]">
              <div className="font-bold text-white">{title}</div>
              {subtitle && <div className="text-slate-300">{subtitle}</div>}
              {crowdPercentage !== null && crowdPercentage !== undefined && (
                <div className="pt-1 text-sky-300 font-semibold">
                  {crowdLevel} • {Number(crowdPercentage).toFixed(1)}%
                </div>
              )}
              {predictedAttendance !== null && predictedAttendance !== undefined && (
                <div className="text-slate-300">
                  Est: {formatNumber(predictedAttendance)}
                  {capacity ? ` / ${formatNumber(capacity)}` : ''}
                </div>
              )}
            </div>
          </Popup>
        </CircleMarker>
      </MapContainer>
    </div>
  );
}
