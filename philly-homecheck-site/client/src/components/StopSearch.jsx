import { useEffect, useState } from 'react';
import { Autocomplete, CircularProgress, TextField } from '@mui/material';

import { formatRouteType } from '../helpers/formatter';
import config from '../config.json';

// SEPTA stop autocomplete. Users don't know GTFS stop IDs, so they type part of a stop or station
// name; the auxiliary route GET /search_stops returns matching stops (with the routes serving them,
// which tells apart stops with the same name) and the selected option carries the stop_id for Q8.
export default function StopSearch({ label, value, onChange, placeholder }) {
  const [input, setInput] = useState(value?.stop_name ?? '');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const text = input.trim();
    if (text.length < 2 || text === value?.stop_name) {
      setOptions(value ? [value] : []);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`http://${config.server_host}:${config.server_port}/search_stops?name=${encodeURIComponent(text)}`,
        { signal: controller.signal })
        .then(res => res.json())
        .then(resJson => setOptions(Array.isArray(resJson) ? resJson : []))
        .catch(err => { if (err.name !== 'AbortError') console.error(err); })
        .finally(() => setLoading(false));
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [input]);

  // route_type is the lowest GTFS type among the routes, so only name the mode when one route serves the stop
  const describe = (option) => {
    if (!option.routes) return 'No routes listed for this stop';
    return option.routes.includes(',') ? `Routes ${option.routes}` : `${formatRouteType(option.route_type)} route ${option.routes}`;
  };

  return (
    <div className='search-field'>
      {label}
      <Autocomplete
        value={value}
        onChange={(e, option) => onChange(option)}
        inputValue={input}
        onInputChange={(e, text) => setInput(text)}
        options={options}
        filterOptions={(x) => x}
        getOptionLabel={(option) => option.stop_name ?? ''}
        isOptionEqualToValue={(option, v) => option.stop_id === v.stop_id}
        noOptionsText={input.trim().length < 2 ? 'Type at least 2 characters of a stop or station name' : 'No matching SEPTA stop'}
        loading={loading}
        renderOption={(props, option) => (
          <li {...props} key={option.stop_id}>
            <div>
              <div className='option-title'>{option.stop_name}</div>
              <div className='option-meta'>{describe(option)}</div>
            </div>
          </li>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder={placeholder ?? 'Start typing a stop or station, e.g. Suburban Station'}
            InputProps={{
              ...params.InputProps,
              endAdornment: (
                <>
                  {loading ? <CircularProgress color='inherit' size={16} /> : null}
                  {params.InputProps.endAdornment}
                </>
              ),
            }}
          />
        )}
      />
    </div>
  );
}
