// The copy of the data file built into the site. The server uses it, and
// the browser downloads it only if the newer copy on GitHub can't be read.
import data from './argo_sample.json';
import { useDataFile } from './index.js';

export const loadBundled = () => useDataFile(data);
