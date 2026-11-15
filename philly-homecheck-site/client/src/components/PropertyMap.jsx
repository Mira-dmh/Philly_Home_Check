import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const brickPin = L.divIcon({
  className: 'property-pin',
  html: '<span class="property-pin-dot" aria-hidden="true"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  popupAnchor: [0, -10],
});

// Sticky muted map for a property report. Uses keyless OpenStreetMap tiles when
// coordinates are available from properties.gis_point; otherwise a placeholder.
export default function PropertyMap({ coords, address, loading = false }) {
  if (loading) {
    return (
      <div className="map-panel map-placeholder">
        <p>Loading map…</p>
      </div>
    );
  }
  if (!coords) {
    return (
      <div className="map-panel map-placeholder">
        <p>Map not available</p>
        <p className="map-placeholder-note">This property has no map coordinates in the city records.</p>
      </div>
    );
  }

  const position = [coords.lat, coords.lon];
  return (
    <div className="map-panel">
      <MapContainer
        center={position}
        zoom={16}
        scrollWheelZoom={false}
        className="property-map"
        key={`${coords.lat},${coords.lon}`}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={position} icon={brickPin}>
          {address ? <Popup>{address}</Popup> : null}
        </Marker>
      </MapContainer>
    </div>
  );
}
