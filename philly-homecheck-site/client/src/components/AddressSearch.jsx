import { useEffect, useState } from 'react';
import { Autocomplete, CircularProgress, TextField } from '@mui/material';

import config from '../config.json';

// Address autocomplete used wherever the user picks a property. Users don't know OPA parcel numbers,
// so they type part of an address; the auxiliary route GET /search_properties returns matching
// addresses and the selected option carries the parcel_number the Q1-Q10 routes need.
// value / onChange work like a controlled MUI Autocomplete (the option object, or null).
export default function AddressSearch({ label, value, onChange, placeholder }) {
  const [input, setInput] = useState(value?.address_normalized ?? '');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);

  // wait until the user stops typing for 300 ms before querying the server
  useEffect(() => {
    const text = input.trim();
    if (text.length < 2 || text === value?.address_normalized) {
      setOptions(value ? [value] : []);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`http://${config.server_host}:${config.server_port}/search_properties?address=${encodeURIComponent(text)}`,
        { signal: controller.signal })
        .then(res => res.json())
        .then(resJson => setOptions(Array.isArray(resJson) ? resJson : []))
        .catch(err => { if (err.name !== 'AbortError') console.error(err); })
        .finally(() => setLoading(false));
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [input]);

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
        getOptionLabel={(option) => option.address_normalized ?? ''}
        isOptionEqualToValue={(option, v) => option.parcel_number === v.parcel_number}
        noOptionsText={input.trim().length < 2 ? 'Type at least 2 characters of the address' : 'No matching Philadelphia address'}
        loading={loading}
        renderOption={(props, option) => (
          <li {...props} key={`${option.address_normalized}-${option.zip_code}`}>
            <div>
              <div className='option-title'>{option.address_normalized}</div>
              <div className='option-meta'>
                Philadelphia, PA {option.zip_code ?? ''}
                {option.parcel_count > 1 ? ` · ${option.parcel_count} units at this address` : ''}
              </div>
            </div>
          </li>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder={placeholder ?? 'Start typing an address, e.g. 912 S 58th St'}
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
