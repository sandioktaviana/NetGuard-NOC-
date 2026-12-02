import { useState } from 'react';
import { LocateFixed, X } from 'lucide-react';
import type { IssueTicket } from '../types';

interface AddUserModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    phone: string;
    address: string;
    district: string;
    city: string;
    odpCode: string;
    ipAddress: string;
    plan: string;
    thresholdMs: number;
    lat?: number;
    lng?: number;
  }) => Promise<void>;
}

export function AddUserModal({ open, onClose, onSubmit }: AddUserModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('Jakarta Selatan');
  const [odpCode, setOdpCode] = useState('');
  const [ipAddress, setIpAddress] = useState('');
  const [plan, setPlan] = useState('Fiber Home 100 Mbps');
  const [thresholdMs, setThresholdMs] = useState(100);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Browser tidak mendukung geolokasi.');
      return;
    }
    setGeoStatus('Mengambil koordinat GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setCoords({ lat, lng });
        setGeoStatus(`Koordinat terdeteksi: ${lat}, ${lng}`);
      },
      () => {
        setGeoStatus('Izin lokasi ditolak atau tidak tersedia.');
      },
      { timeout: 6000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) {
      setError('Nama pengguna dan alamat lengkap wajib diisi.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        phone: phone.trim() || '+62 812-5500-1234',
        address: address.trim(),
        district: district.trim() || 'Pusat',
        city,
        odpCode: odpCode.trim(),
        ipAddress: ipAddress.trim(),
        plan,
        thresholdMs: Number(thresholdMs) || 100,
        lat: coords?.lat,
        lng: coords?.lng,
      });
      setName('');
      setPhone('');
      setAddress('');
      setDistrict('');
      setOdpCode('');
      setIpAddress('');
      setCoords(null);
      setGeoStatus(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah pengguna.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-user-title"
        className="w-full max-w-lg rounded-2xl border border-[#2E2157] bg-[#0B0718] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#241A47] px-6 py-4">
          <h2 id="add-user-title" className="text-base font-semibold text-white">
            Tambah Pengguna &amp; Alamat Pemantauan
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white"
            aria-label="Tutup dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nama Pengguna / Usaha
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Toko Buku Merdeka"
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nomor WhatsApp / Telepon
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+62 812-3456-7890"
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-300">
                Alamat Lengkap Pemasangan
              </label>
              <button
                type="button"
                onClick={handleGetLocation}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
              >
                <LocateFixed className="h-3 w-3" />
                <span>Ambil GPS Lokasi</span>
              </button>
            </div>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Contoh: Jl. Diponegoro No. 25, RT 02/RW 05"
              className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            {geoStatus && <p className="mt-1 text-[11px] text-slate-400">{geoStatus}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Kecamatan</label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Coblong"
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Kota</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                <option value="Jakarta Selatan">Jakarta Selatan</option>
                <option value="Jakarta Pusat">Jakarta Pusat</option>
                <option value="Bandung">Bandung</option>
                <option value="Surabaya">Surabaya</option>
                <option value="Yogyakarta">Yogyakarta</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Kode ODP</label>
              <input
                type="text"
                value={odpCode}
                onChange={(e) => setOdpCode(e.target.value)}
                placeholder="Otomatis jika kosong"
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Alamat IP CPE</label>
              <input
                type="text"
                value={ipAddress}
                onChange={(e) => setIpAddress(e.target.value)}
                placeholder="Otomatis jika kosong"
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Paket Layanan</label>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                <option value="Fiber Home 75 Mbps">Fiber Home 75 Mbps</option>
                <option value="Fiber Home 100 Mbps">Fiber Home 100 Mbps</option>
                <option value="Fiber Home 150 Mbps">Fiber Home 150 Mbps</option>
                <option value="Biz Pro 250 Mbps">Biz Pro 250 Mbps</option>
                <option value="Biz Dedicated 300 Mbps">Biz Dedicated 300 Mbps</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Batas Ping (ms)
              </label>
              <input
                type="number"
                min={20}
                max={500}
                value={thresholdMs}
                onChange={(e) => setThresholdMs(Number(e.target.value))}
                className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs font-mono text-slate-100 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#241A47] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#32235C] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#140E2A]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-5 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Mulai Pantau Pengguna'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DispatchRepairModalProps {
  ticket: IssueTicket | null;
  onClose: () => void;
  onConfirm: (ticketId: string, technician: string, eta: string, note: string) => Promise<void>;
}

const TECHNICIANS = [
  'Rizky Pratama (Tim Lapangan Bandung)',
  'Andi Wijaya (Tim Lapangan Jakarta)',
  'Bagus Santoso (Tim Lapangan Surabaya)',
  'Dewi Kusuma (Tim Lapangan Yogyakarta)',
];

export function DispatchRepairModal({
  ticket,
  onClose,
  onConfirm,
}: DispatchRepairModalProps) {
  const [technician, setTechnician] = useState(TECHNICIANS[0]);
  const [eta, setEta] = useState('45 menit');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!ticket) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm(ticket.id, technician, eta, note);
      setNote('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispatch-title"
        className="w-full max-w-md rounded-2xl border border-[#2E2157] bg-[#0B0718] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#241A47] px-6 py-4">
          <h2 id="dispatch-title" className="text-base font-semibold text-white">
            Tugaskan Teknisi &amp; Tandai Pending
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white"
            aria-label="Tutup dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="rounded-lg border border-[#2E2157] bg-[#060312] p-3 space-y-1">
            <div className="font-mono font-medium text-cyan-400">
              {ticket.receiptNumber} · {ticket.odpCode}
            </div>
            <div className="text-sm font-semibold text-white">{ticket.userName}</div>
            <div className="text-slate-400">
              {ticket.address}, {ticket.city}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">Teknisi Penanganan</label>
            <select
              value={technician}
              onChange={(e) => setTechnician(e.target.value)}
              className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {TECHNICIANS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">
              Estimasi Lama Perbaikan (ETA)
            </label>
            <select
              value={eta}
              onChange={(e) => setEta(e.target.value)}
              className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="20 menit">20 menit</option>
              <option value="45 menit">45 menit</option>
              <option value="1 jam">1 jam</option>
              <option value="2 jam">2 jam</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-300 mb-1">
              Catatan Awal Perbaikan (Opsional)
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Bawa alat OTDR dan kabel dropcore cadangan ke lokasi..."
              className="w-full rounded-lg border border-[#32235C] bg-[#060312] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#241A47] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#32235C] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#140E2A]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] px-5 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? 'Memproses...' : 'Aktifkan Status Pending'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
