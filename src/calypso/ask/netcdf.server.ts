// A small reader for NetCDF classic files (version 1 and 2, the format of
// Argo profile files). It reads the header and fixed-size variables, which
// is all an Argo profile needs. Spec:
// https://docs.unidata.ucar.edu/netcdf-c/current/file_format_specifications.html

type NcType = 1 | 2 | 3 | 4 | 5 | 6; // byte, char, short, int, float, double
const SIZE: Record<NcType, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8 };

export type NcVar = { name: string; shape: number[]; type: NcType; begin: number; record: boolean };
export type NcFile = {
  vars: Map<string, NcVar>;
  read: (name: string) => number[] | string[] | null;
};

export function readNetcdf(buf: ArrayBuffer): NcFile {
  const v = new DataView(buf);
  let o = 0;
  const u32 = () => ((o += 4), v.getUint32(o - 4));
  const name = () => {
    const n = u32();
    const s = new TextDecoder().decode(new Uint8Array(buf, o, n));
    o += Math.ceil(n / 4) * 4;
    return s;
  };
  if (v.getUint8(0) !== 0x43 || v.getUint8(1) !== 0x44 || v.getUint8(2) !== 0x46)
    throw new Error("not a NetCDF file");
  const version = v.getUint8(3);
  if (version !== 1 && version !== 2) throw new Error(`unsupported NetCDF version ${version}`);
  o = 4;
  u32(); // number of records
  const skipAttrs = () => {
    const tag = u32();
    const n = u32();
    if (tag !== 0x0c && n !== 0) throw new Error("bad attribute list");
    for (let i = 0; i < n; i++) {
      name();
      const type = u32() as NcType;
      const count = u32();
      o += Math.ceil((count * SIZE[type]) / 4) * 4;
    }
  };

  const dims: { len: number }[] = [];
  const dimTag = u32();
  const nDims = u32();
  if (dimTag !== 0x0a && nDims !== 0) throw new Error("bad dimension list");
  for (let i = 0; i < nDims; i++) {
    name();
    dims.push({ len: u32() });
  }
  skipAttrs(); // global attributes

  const vars = new Map<string, NcVar>();
  const varTag = u32();
  const nVars = u32();
  if (varTag !== 0x0b && nVars !== 0) throw new Error("bad variable list");
  for (let i = 0; i < nVars; i++) {
    const vname = name();
    const ids = Array.from({ length: u32() }, () => u32());
    skipAttrs();
    const type = u32() as NcType;
    u32(); // vsize
    const begin = version === 1 ? u32() : Number(((o += 8), v.getBigUint64(o - 8)));
    const shape = ids.map((d) => dims[d]!.len);
    // A download that broke off would look like a float without that measurement.
    if (shape[0] !== 0 && begin + shape.reduce((a, b) => a * b, 1) * SIZE[type] > buf.byteLength)
      throw new Error("the NetCDF file is cut short");
    vars.set(vname, { name: vname, shape, type, begin, record: shape[0] === 0 });
  }

  function read(vname: string): number[] | string[] | null {
    const x = vars.get(vname);
    if (!x || x.record) return null; // record (unlimited) variables aren't needed for Argo profiles
    const count = x.shape.reduce((a, b) => a * b, 1);
    if (x.type === 2) {
      // char arrays: one string per row of the last dimension
      const width = x.shape[x.shape.length - 1] || 1;
      const bytes = new Uint8Array(buf, x.begin, count);
      const rows: string[] = [];
      for (let i = 0; i < count; i += width)
        rows.push(String.fromCharCode(...bytes.subarray(i, i + width)));
      return rows;
    }
    const out = new Array<number>(count);
    const step = SIZE[x.type];
    for (let i = 0, p = x.begin; i < count; i++, p += step) {
      out[i] =
        x.type === 1
          ? v.getInt8(p)
          : x.type === 3
            ? v.getInt16(p)
            : x.type === 4
              ? v.getInt32(p)
              : x.type === 5
                ? v.getFloat32(p)
                : v.getFloat64(p);
    }
    return out;
  }

  return { vars, read };
}
