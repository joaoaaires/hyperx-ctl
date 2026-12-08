#!/usr/bin/env node
/**
 * Extract HID reports from a USBPcap capture (classic .pcap, linktype 249) into a fixture file.
 *
 * Output lines:  <KIND> <hex bytes>
 *   OUT       interrupt OUT payload (output report; first byte = report ID)
 *   IN        interrupt IN payload  (input report)
 *   FEAT_SET  SET_REPORT(feature) data stage, prefixed with the report ID from wValue
 *   FEAT_GET  GET_REPORT(feature) response data
 *
 * Usage: node tools/pcap-to-fixtures.ts <capture.pcap> <out.hex> [--device <address>]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const LINKTYPE_USBPCAP = 249;
const XFER_INTERRUPT = 1;
const XFER_CONTROL = 2;

interface Packet { data: Buffer }

function readPcap(buf: Buffer): { linktype: number; packets: Packet[] } {
  const magic = buf.readUInt32LE(0);
  const le = magic === 0xa1b2c3d4 || magic === 0xa1b23c4d;
  if (!le && buf.readUInt32BE(0) !== 0xa1b2c3d4 && buf.readUInt32BE(0) !== 0xa1b23c4d) {
    throw new Error('not a classic pcap file (save as .pcap, not .pcapng)');
  }
  const u32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const linktype = u32(20);
  const packets: Packet[] = [];
  let off = 24;
  while (off + 16 <= buf.length) {
    const incl = u32(off + 8);
    packets.push({ data: buf.subarray(off + 16, off + 16 + incl) });
    off += 16 + incl;
  }
  return { linktype, packets };
}

function main(): number {
  const args = process.argv.slice(2);
  const devIdx = args.indexOf('--device');
  const deviceFilter = devIdx >= 0 ? Number(args.splice(devIdx, 2)[1]) : undefined;
  const [input, output] = args;
  if (!input || !output) {
    console.error('usage: pcap-to-fixtures <capture.pcap> <out.hex> [--device <address>]');
    return 2;
  }
  const { linktype, packets } = readPcap(readFileSync(input));
  if (linktype !== LINKTYPE_USBPCAP) throw new Error(`unexpected linktype ${linktype} (want USBPcap 249)`);

  const lines: string[] = [];
  // control transfers: remember pending GET_REPORT by IRP id
  const pendingGet = new Map<string, number>();
  for (const { data } of packets) {
    if (data.length < 27) continue;
    const headerLen = data.readUInt16LE(0);
    const irp = data.readBigUInt64LE(2).toString(16);
    const info = data.readUInt8(16); // bit0: 1 = PDO->FDO (completion / IN)
    const device = data.readUInt16LE(19);
    const endpoint = data.readUInt8(21);
    const transfer = data.readUInt8(22);
    if (deviceFilter !== undefined && device !== deviceFilter) continue;
    const payload = data.subarray(headerLen);
    if (transfer === XFER_INTERRUPT && payload.length > 0) {
      lines.push(`${endpoint & 0x80 ? 'IN' : 'OUT'} ${payload.toString('hex')}`);
    } else if (transfer === XFER_CONTROL) {
      // USBPcap control header carries an extra "stage" byte at offset 27; the setup packet
      // (8 bytes) plus any OUT data follows the header on the host->device (info bit0 = 0) record.
      if (!(info & 1) && payload.length >= 8) {
        const bmRequestType = payload[0]!;
        const bRequest = payload[1]!;
        const wValue = payload.readUInt16LE(2);
        const reportType = wValue >> 8;
        const reportId = wValue & 0xff;
        if (bmRequestType === 0x21 && bRequest === 0x09 && reportType === 3 && payload.length > 8) {
          lines.push(`FEAT_SET ${Buffer.concat([Buffer.from([reportId]), payload.subarray(8)]).toString('hex')}`);
        } else if (bmRequestType === 0x21 && bRequest === 0x09 && reportType === 2 && payload.length > 8) {
          lines.push(`OUT ${Buffer.concat([Buffer.from([reportId]), payload.subarray(8)]).toString('hex')}`);
        } else if (bmRequestType === 0xa1 && bRequest === 0x01 && reportType === 3) {
          pendingGet.set(irp, reportId);
        }
      } else if (info & 1 && pendingGet.has(irp) && payload.length > 0) {
        const reportId = pendingGet.get(irp)!;
        pendingGet.delete(irp);
        const body = reportId === 0 ? Buffer.concat([Buffer.from([0]), payload]) : payload;
        lines.push(`FEAT_GET ${body.toString('hex')}`);
      }
    }
  }
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, lines.join('\n') + '\n');
  console.log(`${lines.length} reports -> ${output}`);
  return 0;
}

process.exit(main());
