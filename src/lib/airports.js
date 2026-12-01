// A short list of airports used to fill in a new station's details (name, country, position on the globe).
// Any other airport can still be typed in by hand.
export const AIRPORTS = [
  ['ACC', 'Accra Kotoka', 'Ghana', 5.605, -0.167], ['ABV', 'Abuja', 'Nigeria', 9.007, 7.263], ['KAN', 'Kano', 'Nigeria', 12.048, 8.524],
  ['PHC', 'Port Harcourt', 'Nigeria', 5.015, 6.95], ['NBO', 'Nairobi Jomo Kenyatta', 'Kenya', -1.319, 36.928], ['ADD', 'Addis Ababa Bole', 'Ethiopia', 8.978, 38.799],
  ['JNB', 'Johannesburg O. R. Tambo', 'South Africa', -26.139, 28.246], ['CPT', 'Cape Town', 'South Africa', -33.965, 18.602], ['CAI', 'Cairo', 'Egypt', 30.122, 31.406],
  ['CMN', 'Casablanca Mohammed V', 'Morocco', 33.367, -7.59], ['DSS', 'Dakar Blaise Diagne', 'Senegal', 14.67, -17.073], ['LFW', 'Lomé', 'Togo', 6.166, 1.255],
  ['DLA', 'Douala', 'Cameroon', 4.006, 9.719], ['KGL', 'Kigali', 'Rwanda', -1.969, 30.139], ['DAR', 'Dar es Salaam', 'Tanzania', -6.878, 39.203],
  ['EBB', 'Entebbe', 'Uganda', 0.042, 32.444], ['LAD', 'Luanda', 'Angola', -8.858, 13.231],
  ['CDG', 'Paris Charles de Gaulle', 'France', 49.01, 2.548], ['AMS', 'Amsterdam Schiphol', 'Netherlands', 52.31, 4.768], ['FRA', 'Frankfurt', 'Germany', 50.033, 8.57],
  ['MAD', 'Madrid Barajas', 'Spain', 40.472, -3.561], ['FCO', 'Rome Fiumicino', 'Italy', 41.8, 12.239], ['IST', 'Istanbul', 'Turkey', 41.275, 28.752],
  ['MAN', 'Manchester', 'United Kingdom', 53.354, -2.275], ['DUB', 'Dublin', 'Ireland', 53.421, -6.27], ['ZRH', 'Zurich', 'Switzerland', 47.458, 8.548],
  ['DOH', 'Doha Hamad', 'Qatar', 25.273, 51.608], ['AUH', 'Abu Dhabi', 'United Arab Emirates', 24.433, 54.651], ['JED', 'Jeddah', 'Saudi Arabia', 21.68, 39.157],
  ['RUH', 'Riyadh', 'Saudi Arabia', 24.958, 46.699], ['HKG', 'Hong Kong', 'Hong Kong', 22.308, 113.918], ['BKK', 'Bangkok Suvarnabhumi', 'Thailand', 13.69, 100.75],
  ['KUL', 'Kuala Lumpur', 'Malaysia', 2.746, 101.71], ['DEL', 'Delhi', 'India', 28.556, 77.1], ['BOM', 'Mumbai', 'India', 19.089, 72.868],
  ['NRT', 'Tokyo Narita', 'Japan', 35.772, 140.393], ['ICN', 'Seoul Incheon', 'South Korea', 37.46, 126.441],
  ['JFK', 'New York JFK', 'United States', 40.64, -73.779], ['MIA', 'Miami', 'United States', 25.793, -80.291], ['ATL', 'Atlanta', 'United States', 33.637, -84.428],
  ['YYZ', 'Toronto Pearson', 'Canada', 43.677, -79.63], ['GRU', 'São Paulo Guarulhos', 'Brazil', -23.436, -46.473], ['MEX', 'Mexico City', 'Mexico', 19.436, -99.072],
  ['SYD', 'Sydney', 'Australia', -33.946, 151.177],
].map(([code, name, country, lat, lon]) => ({ code, name, country, lat, lon }))
export const STATION_KINDS = ['Main base · MRO hangar', 'Regional warehouse', 'Satellite store', 'Line station']
