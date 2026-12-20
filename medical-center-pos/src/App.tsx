import { useEffect, useRef, useState, type FormEvent } from "react";
import "./App.css";

const API = "http://localhost:3000/api";

type User = {
  id: string;
  username: string;
  displayName: string;
  role: "OWNER" | "STAFF";
};

type DashboardSection =
  | "Overview"
  | "Appointments & Queues"
  | "Patients"
  | "Billing & Payments"
  | "Provider Settlements"
  | "Reports"
  | "Settings";

type Doctor = {
  id: string;
  full_name: string;
  fullName?: string;
  is_active?: number | boolean;
};

type Patient = {
  id: string;
  full_name: string;
  fullName?: string;
  phone: string;
};

type Appointment = {
  id: string;
  patient_id?: string;
  doctor_id?: string;
  appointment_date?: string;
  queue_number: number;
  patient_name?: string;
  doctor_name?: string;
  booking_source: string;
  status: string;
  notes?: string | null;
};

const navigation: {
  label: DashboardSection;
  description: string;
}[] = [
  { label: "Overview", description: "Today's summary" },
  { label: "Appointments & Queues", description: "Bookings and doctor queues" },
  { label: "Patients", description: "Patient registration and search" },
  { label: "Billing & Payments", description: "Invoices and collections" },
  { label: "Provider Settlements", description: "Doctor and laboratory payouts" },
  { label: "Reports", description: "Daily and monthly reports" },
  { label: "Settings", description: "Users and centre configuration" },
];

function localDateString() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

class ApiRequestError extends Error {
  status: number;
  code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiRequestError(
      typeof data.error === "string"
        ? data.error
        : `Request failed (${response.status}).`,
      response.status,
      typeof data.code === "string" ? data.code : undefined,
    );
  }

  return data as T;
}

function doctorName(doctor: Doctor) {
  return doctor.full_name ?? doctor.fullName ?? "Unnamed doctor";
}

function patientName(patient: Patient) {
  return patient.full_name ?? patient.fullName ?? "Unnamed patient";
}

const statusTransitions: Record<string, string[]> = {
  BOOKED: ["ARRIVED", "CANCELLED", "NO_SHOW"],
  ARRIVED: ["WAITING", "CANCELLED", "NO_SHOW"],
  WAITING: ["READY", "CANCELLED", "NO_SHOW"],
  READY: ["IN_CONSULTATION", "CANCELLED", "NO_SHOW"],
  IN_CONSULTATION: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

function statusLabel(status: string) {
  return status.replaceAll("_", " ");
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeSection, setActiveSection] =
    useState<DashboardSection>("Overview");

  useEffect(() => {
    let active = true;

    fetch(`${API}/auth/me`, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((data) => {
        if (active && data?.user) setUser(data.user);
      })
      .catch(() => {
        if (active) setError("Cannot connect to the local POS server.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const data = await apiRequest<{ user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });

      setUser(data.user);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setError("");

    try {
      await apiRequest("/auth/logout", { method: "POST" });
      setUser(null);
      setPassword("");
      setActiveSection("Overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Logout failed.");
    }
  }

  if (loading) {
    return <main className="pos-shell">Loading Medical Center POS…</main>;
  }

  if (user) {
    const visibleNavigation = navigation.filter(
      (item) => item.label !== "Settings" || user.role === "OWNER",
    );

    const sectionDescriptions: Record<DashboardSection, string> = {
      Overview: "An overview of the medical centre's daily operations.",
      "Appointments & Queues":
        "Book appointments, register walk-ins and manage each doctor's queue.",
      Patients: "Register patients and find existing patient records.",
      "Billing & Payments":
        "Create invoices, collect payments and issue receipts.",
      "Provider Settlements":
        "Review doctor fees and laboratory provider balances and payouts.",
      Reports: "Review collections, cash reconciliation and financial reports.",
      Settings: "Manage staff accounts, doctors, services and centre settings.",
    };

    return (
      <div className="dashboard-layout">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">MC</div>
            <div>
              <strong>Medical Center</strong>
              <span>Point of Sale</span>
            </div>
          </div>

          <p className="nav-heading">WORKSPACE</p>

          <nav className="sidebar-nav">
            {visibleNavigation.map((item) => (
              <button
                key={item.label}
                className={`nav-item ${
                  activeSection === item.label ? "active" : ""
                }`}
                onClick={() => setActiveSection(item.label)}
              >
                <span>{item.label}</span>
                <span className="nav-chevron">›</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-footer">
            <span className="status-dot" />
            <span>Local POS</span>
            <span className="offline-label">Offline-ready</span>
          </div>
        </aside>

        <main className="dashboard-main">
          <header className="topbar">
            <div>
              <p className="eyebrow">MEDICAL CENTER POS</p>
              <h1>{activeSection}</h1>
            </div>

            <div className="user-menu">
              <div className="avatar">
                {user.displayName.charAt(0).toUpperCase()}
              </div>
              <div className="user-details">
                <strong>{user.displayName}</strong>
                <span>{user.role}</span>
              </div>
              <button className="logout-button" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </header>

          {error && <p className="error-message global-error">{error}</p>}

          <section className="page-content">
            <div className="welcome-row">
              <div>
                <h2>
                  {activeSection === "Overview"
                    ? `Welcome back, ${user.displayName}`
                    : activeSection}
                </h2>
                <p>{sectionDescriptions[activeSection]}</p>
              </div>
              <span className="role-badge">{user.role}</span>
            </div>

            {activeSection === "Overview" ? (
              <Overview
                onNavigate={setActiveSection}
                displayName={user.displayName}
              />
            ) : activeSection === "Appointments & Queues" ? (
              <AppointmentsPage actorId={user.id} />
            ) : activeSection === "Patients" ? (
              <PatientsPage />
            ) : activeSection === "Provider Settlements" ? (
              <ProviderSettlementsPage actorId={user.id} />
            ) : (
              <section className="panel section-placeholder">
                <div className="placeholder-symbol">✦</div>
                <h3>{activeSection}</h3>
                <p>{sectionDescriptions[activeSection]}</p>
                <p className="muted">
                  This module has not been implemented yet. Your existing
                  authentication and database remain in place.
                </p>
                <button
                  className="secondary-button"
                  onClick={() => setActiveSection("Overview")}
                >
                  Back to overview
                </button>
              </section>
            )}
          </section>
        </main>
      </div>
    );
  }

  return (
    <main className="pos-shell">
      <section className="pos-card">
        <p className="eyebrow">MEDICAL CENTER POS</p>
        <h1>Sign in</h1>
        <p className="muted">Use your authorized staff account to continue.</p>

        <form onSubmit={handleLogin}>
          <label htmlFor="username">Username</label>
          <input
            id="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            maxLength={100}
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            maxLength={256}
            required
          />

          {error && <p className="error-message">{error}</p>}

          <button
            className="primary-button"
            type="submit"
            disabled={submitting}
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}

function Overview({
  onNavigate,
  displayName,
}: {
  onNavigate: (section: DashboardSection) => void;
  displayName: string;
}) {
  return (
    <>
      <div className="section-heading">
        <h3>Today's operations</h3>
        <span>Live figures will appear when connected</span>
      </div>

      <div className="summary-grid">
        <SummaryCard
          title="Appointments"
          description="Today's bookings and walk-ins"
          icon="calendar"
        />
        <SummaryCard
          title="Pending payments"
          description="Invoices awaiting full payment"
          icon="credit-card"
        />
        <SummaryCard
          title="Patients waiting"
          description="Patients in doctor queues"
          icon="users"
        />
        <SummaryCard
          title="Today's collections"
          description="Confirmed payments received"
          icon="wallet"
        />
      </div>

      <div className="overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>Appointment & queue management</h3>
              <p>Manage patient flow throughout the day.</p>
            </div>
          </div>

          <button
            className="action-row"
            onClick={() => onNavigate("Appointments & Queues")}
          >
            <span className="action-icon">01</span>
            <span>
              <strong>Appointments & queues</strong>
              <small>Bookings, walk-ins and doctor queues</small>
            </span>
            <span className="nav-chevron">›</span>
          </button>

          <button
            className="action-row"
            onClick={() => onNavigate("Patients")}
          >
            <span className="action-icon">02</span>
            <span>
              <strong>Patient records</strong>
              <small>Register and search patients</small>
            </span>
            <span className="nav-chevron">›</span>
          </button>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>Financial operations</h3>
              <p>Payments, settlements and reporting.</p>
            </div>
          </div>

          {(
            [
              ["03", "Billing & payments", "Invoices, collections and receipts", "Billing & Payments"],
              ["04", "Provider settlements", "Doctor and lab provider payouts", "Provider Settlements"],
              ["05", "Reports & reconciliation", "Collections and daily cash closing", "Reports"],
            ] as const
          ).map(([number, title, description, section]) => (
            <button
              className="action-row"
              key={number}
              onClick={() => onNavigate(section)}
            >
              <span className="action-icon">{number}</span>
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <span className="nav-chevron">›</span>
            </button>
          ))}
        </section>
      </div>

      <div className="notice">
        <strong>Dashboard foundation</strong>
        <p>
          Welcome back, {displayName}. Appointment and patient management are
          now connected to the local database. Financial cards remain
          placeholders until billing is implemented.
        </p>
      </div>
    </>
  );
}

function AppointmentsPage({ actorId }: { actorId: string }) {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [selectedDate, setSelectedDate] = useState(localDateString());
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");
  const [showBooking, setShowBooking] = useState(false);
  const [saving, setSaving] = useState(false);

  const [patientQuery, setPatientQuery] = useState("");
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [bookingSource, setBookingSource] = useState("PHONE");
  const [appointmentNotes, setAppointmentNotes] = useState("");

  const [newPatientName, setNewPatientName] = useState("");
  const [newPatientPhone, setNewPatientPhone] = useState("");
  const [registeringPatient, setRegisteringPatient] = useState(false);

  const [invoiceAppointmentId, setInvoiceAppointmentId] = useState("");

  async function loadDoctors() {
    setLoadingDoctors(true);
    setPageError("");

    try {
      const data = await apiRequest<{ doctors: Doctor[] }>("/doctors");
      const list = data.doctors ?? [];
      setDoctors(list);

      if (list.length > 0) {
        setSelectedDoctorId((current) =>
          current && list.some((doctor) => doctor.id === current)
            ? current
            : list[0].id,
        );
      } else {
        setSelectedDoctorId("");
      }
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not load doctors.",
      );
    } finally {
      setLoadingDoctors(false);
    }
  }

  async function loadQueue() {
    if (!selectedDoctorId || !selectedDate) {
      setAppointments([]);
      return;
    }

    setLoadingQueue(true);
    setPageError("");

    try {
      const params = new URLSearchParams({
        date: selectedDate,
        doctorId: selectedDoctorId,
      });

      const data = await apiRequest<{ appointments: Appointment[] }>(
        `/appointments?${params.toString()}`,
      );

      setAppointments(data.appointments ?? []);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not load the queue.",
      );
    } finally {
      setLoadingQueue(false);
    }
  }

  useEffect(() => {
    void loadDoctors();
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [selectedDoctorId, selectedDate]);

  useEffect(() => {
    setInvoiceAppointmentId("");
  }, [selectedDoctorId, selectedDate]);

  async function searchPatients(query: string) {
    setPatientQuery(query);
    setSelectedPatient(null);

    if (query.trim().length < 2) {
      setPatientResults([]);
      return;
    }

    try {
      const params = new URLSearchParams({ q: query.trim() });
      const data = await apiRequest<{ patients: Patient[] }>(
        `/patients?${params.toString()}`,
      );
      setPatientResults(data.patients ?? []);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Patient search failed.",
      );
    }
  }

  async function bookAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedPatient || !selectedDoctorId) {
      setPageError("Select a patient and a doctor before booking.");
      return;
    }

    setSaving(true);
    setPageError("");
    setNotice("");

    try {
      await apiRequest("/appointments", {
        method: "POST",
        body: JSON.stringify({
          patient_id: selectedPatient.id,
          doctor_id: selectedDoctorId,
          appointment_date: selectedDate,
          booking_source: bookingSource,
          notes: appointmentNotes.trim() || null,
        }),
      });

      setNotice(`Appointment booked for ${patientName(selectedPatient)}.`);
      setShowBooking(false);
      setSelectedPatient(null);
      setPatientQuery("");
      setPatientResults([]);
      setAppointmentNotes("");
      await loadQueue();
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not book appointment.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(appointmentId: string, status: string) {
    setPageError("");
    setNotice("");

    try {
      await apiRequest(`/appointments/${appointmentId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

      setNotice(`Appointment status updated to ${statusLabel(status)}.`);
      await loadQueue();
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not update appointment.",
      );
    }
  }

  const selectedDoctor = doctors.find(
    (doctor) => doctor.id === selectedDoctorId,
  );

  return (
    <div className="appointments-page">
      <section className="panel queue-controls">
        <div className="panel-heading">
          <div>
            <h3>Doctor's daily queue</h3>
            <p>Select a doctor and date to view appointments.</p>
          </div>
          <button
            className="secondary-button refresh-button"
            onClick={() => void loadQueue()}
            disabled={loadingQueue || !selectedDoctorId}
          >
            {loadingQueue ? "Refreshing…" : "Refresh queue"}
          </button>
        </div>

        <div className="filter-grid">
          <div className="field">
            <label htmlFor="queue-doctor">Doctor</label>
            <select
              id="queue-doctor"
              value={selectedDoctorId}
              onChange={(event) => setSelectedDoctorId(event.target.value)}
              disabled={loadingDoctors || doctors.length === 0}
            >
              {doctors.length === 0 && <option value="">No doctors found</option>}
              {doctors.map((doctor) => (
                <option value={doctor.id} key={doctor.id}>
                  {doctorName(doctor)}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="queue-date">Appointment date</label>
            <input
              id="queue-date"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </div>
        </div>

        {selectedDoctor && (
          <div className="queue-summary">
            <span>
              Queue for <strong>{doctorName(selectedDoctor)}</strong>
            </span>
            <span>
              <strong>{appointments.length}</strong>{" "}
              {appointments.length === 1 ? "appointment" : "appointments"}
            </span>
          </div>
        )}
      </section>

      {pageError && <p className="error-message inline-message">{pageError}</p>}
      {notice && <p className="success-message">{notice}</p>}

      <section className="panel queue-panel">
        <div className="panel-heading">
          <div>
            <h3>Appointments</h3>
            <p>Appointments are numbered separately for each doctor.</p>
          </div>
          <button
            className="primary-action"
            onClick={() => {
              setShowBooking((current) => !current);
              setPageError("");
              setNotice("");
            }}
            disabled={!selectedDoctorId}
          >
            {showBooking ? "Close booking" : "+ New appointment"}
          </button>
        </div>

        {showBooking && (
          <form className="booking-form" onSubmit={bookAppointment}>
            <h4>Book an appointment</h4>

            <div className="field">
              <label htmlFor="patient-search">Find existing patient</label>
              <input
                id="patient-search"
                value={patientQuery}
                onChange={(event) => void searchPatients(event.target.value)}
                placeholder="Search by patient name or phone"
                autoComplete="off"
              />
              {patientResults.length > 0 && (
                <div className="patient-results">
                  {patientResults.map((patient) => (
                    <button
                      type="button"
                      key={patient.id}
                      className="patient-result"
                      onClick={() => {
                        setSelectedPatient(patient);
                        setPatientQuery(patientName(patient));
                        setPatientResults([]);
                      }}
                    >
                      <strong>{patientName(patient)}</strong>
                      <span>{patient.phone}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedPatient && (
              <p className="selected-patient">
                Selected patient: <strong>{patientName(selectedPatient)}</strong>
                {" · "}
                {selectedPatient.phone}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setSelectedPatient(null);
                    setPatientQuery("");
                  }}
                >
                  Change
                </button>
              </p>
            )}

            {!selectedPatient && (
              <details className="register-patient">
                <summary>Register a new patient</summary>
                <div className="register-fields">
                  <div className="field">
                    <label htmlFor="new-patient-name">Patient name</label>
                    <input
                      id="new-patient-name"
                      value={newPatientName}
                      onChange={(event) => setNewPatientName(event.target.value)}
                      required
                      maxLength={150}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="new-patient-phone">Phone number</label>
                    <input
                      id="new-patient-phone"
                      value={newPatientPhone}
                      onChange={(event) => setNewPatientPhone(event.target.value)}
                      required
                      maxLength={30}
                    />
                  </div>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={
                      registeringPatient ||
                      !newPatientName.trim() ||
                      !newPatientPhone.trim()
                    }
                    onClick={() => {
                      const form = document.getElementById(
                        "new-patient-name",
                      ) as HTMLInputElement | null;
                      if (form?.value.trim()) {
                        void registerPatientFromButton(
                          newPatientName,
                          newPatientPhone,
                          setRegisteringPatient,
                          setPageError,
                          setSelectedPatient,
                          setPatientQuery,
                          setNewPatientName,
                          setNewPatientPhone,
                          setNotice,
                        );
                      }
                    }}
                  >
                    {registeringPatient ? "Registering…" : "Register patient"}
                  </button>
                </div>
              </details>
            )}

            <div className="filter-grid">
              <div className="field">
                <label htmlFor="booking-source">Booking source</label>
                <select
                  id="booking-source"
                  value={bookingSource}
                  onChange={(event) => setBookingSource(event.target.value)}
                >
                  <option value="PHONE">Phone</option>
                  <option value="MESSAGE">Message</option>
                  <option value="WALK_IN">Walk-in</option>
                  <option value="IN_PERSON">In-person</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="appointment-notes">Notes (optional)</label>
                <input
                  id="appointment-notes"
                  value={appointmentNotes}
                  onChange={(event) => setAppointmentNotes(event.target.value)}
                  maxLength={500}
                  placeholder="Optional notes"
                />
              </div>
            </div>

            <div className="booking-actions">
              <button
                className="primary-action"
                type="submit"
                disabled={saving || !selectedPatient}
              >
                {saving ? "Booking…" : "Confirm appointment"}
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setShowBooking(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {loadingQueue ? (
          <p className="empty-state">Loading appointments…</p>
        ) : appointments.length === 0 ? (
          <div className="empty-state">
            <strong>No appointments for this date</strong>
            <p>Choose another date or create a new appointment.</p>
          </div>
        ) : (
          <div className="queue-list">
            {appointments
              .slice()
              .sort((a, b) => a.queue_number - b.queue_number)
              .map((appointment) => {
                const nextStatuses =
                  statusTransitions[appointment.status] ?? [];

                return (
                  <article className="queue-item" key={appointment.id}>
                    <div className="queue-number">
                      <span>QUEUE</span>
                      <strong>{appointment.queue_number}</strong>
                    </div>

                    <div className="queue-patient">
                      <strong>
                        {appointment.patient_name ?? "Patient"}
                      </strong>
                      <span>
                        {appointment.booking_source.replaceAll("_", " ")}
                      </span>
                    </div>

                    <div className="queue-status-area">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setInvoiceAppointmentId(appointment.id)}
                      >
                        View invoice
                      </button>
                      <span
                        className={`status-pill status-${appointment.status.toLowerCase()}`}
                      >
                        {statusLabel(appointment.status)}
                      </span>
                      {nextStatuses.length > 0 && (
                        <select
                          aria-label={`Update status for queue ${appointment.queue_number}`}
                          value=""
                          onChange={(event) => {
                            if (event.target.value) {
                              void updateStatus(
                                appointment.id,
                                event.target.value,
                              );
                            }
                          }}
                        >
                          <option value="">Update status…</option>
                          {nextStatuses.map((status) => (
                            <option value={status} key={status}>
                              {statusLabel(status)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </article>
                );
              })}
          </div>
        )}
      </section>

      {invoiceAppointmentId &&
        !loadingQueue &&
        appointments.some(
          (appointment) => appointment.id === invoiceAppointmentId,
        ) && (
          <AppointmentInvoicePanel
            key={invoiceAppointmentId}
            appointmentId={invoiceAppointmentId}
            patientId={
              appointments.find((item) => item.id === invoiceAppointmentId)
                ?.patient_id ?? ""
            }
            appointmentStatus={
              appointments.find((item) => item.id === invoiceAppointmentId)
                ?.status ?? ""
            }
            actorId={actorId}
            onClose={() => setInvoiceAppointmentId("")}
          />
        )}

      <div className="notice">
        <strong>Payment control reminder</strong>
        <p>
          Billing has not been implemented yet. Do not move an appointment to
          IN CONSULTATION until payment verification is enforced by the backend.
        </p>
      </div>
    </div>
  );
}

async function registerPatientFromButton(
  name: string,
  phone: string,
  setRegistering: (value: boolean) => void,
  setError: (value: string) => void,
  setSelectedPatient: (value: Patient | null) => void,
  setPatientQuery: (value: string) => void,
  setName: (value: string) => void,
  setPhone: (value: string) => void,
  setNotice: (value: string) => void,
) {
  setRegistering(true);
  setError("");

  try {
    const data = await apiRequest<{ patient: Patient }>("/patients", {
      method: "POST",
      body: JSON.stringify({
        full_name: name.trim(),
        phone: phone.trim(),
      }),
    });

    setSelectedPatient(data.patient);
    setPatientQuery(patientName(data.patient));
    setName("");
    setPhone("");
    setNotice("Patient registered. You can now book the appointment.");
  } catch (err) {
    setError(
      err instanceof Error ? err.message : "Could not register patient.",
    );
  } finally {
    setRegistering(false);
  }
}

function PatientsPage() {
  const [query, setQuery] = useState("");
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(false);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  async function search() {
    setLoadingPatients(true);
    setPageError("");

    try {
      const params = new URLSearchParams({ q: query.trim() });
      const data = await apiRequest<{ patients: Patient[] }>(
        `/patients?${params.toString()}`,
      );
      setPatients(data.patients ?? []);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Patient search failed.",
      );
    } finally {
      setLoadingPatients(false);
    }
  }

  async function createPatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setPageError("");
    setNotice("");

    try {
      await apiRequest("/patients", {
        method: "POST",
        body: JSON.stringify({
          full_name: name.trim(),
          phone: phone.trim(),
        }),
      });

      setNotice("Patient registered successfully.");
      setName("");
      setPhone("");
      await search();
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not register patient.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="patients-page">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>Register a patient</h3>
            <p>Only the patient's name and phone number are required.</p>
          </div>
        </div>

        <form className="patient-registration-form" onSubmit={createPatient}>
          <div className="field">
            <label htmlFor="patient-name">Full name</label>
            <input
              id="patient-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={150}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="patient-phone">Phone number</label>
            <input
              id="patient-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={30}
              required
            />
          </div>
          <button className="primary-action" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Register patient"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>Patient records</h3>
            <p>Search using a patient's name or phone number.</p>
          </div>
        </div>

        <form
          className="patient-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <input
            aria-label="Search patients"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Enter name or phone number"
          />
          <button className="secondary-button" type="submit">
            Search
          </button>
        </form>

        {pageError && <p className="error-message inline-message">{pageError}</p>}
        {notice && <p className="success-message">{notice}</p>}

        {loadingPatients ? (
          <p className="empty-state">Searching…</p>
        ) : patients.length > 0 ? (
          <div className="patient-table">
            <div className="patient-table-heading">
              <span>Patient name</span>
              <span>Phone</span>
            </div>
            {patients.map((patient) => (
              <div className="patient-table-row" key={patient.id}>
                <strong>{patientName(patient)}</strong>
                <span>{patient.phone}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-state">
            Search for a patient to see matching records.
          </p>
        )}
      </section>
    </div>
  );
}

function SummaryCard({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon: string;
}) {
  return (
    <section className="summary-card">
      <div className="summary-card-top">
        <span>{title}</span>
        <span className="summary-icon">{icon}</span>
      </div>
      <div className="summary-value">—</div>
      <p>{description}</p>
      <span className="data-pending">Awaiting database integration</span>
    </section>
  );
}

type DoctorSettlementHistory = {
  doctor: { id: string; full_name: string };
  settlements: Array<{
    id: string;
    period_start: string;
    period_end: string;
    status: string;
    amount_due_minor: number;
    amount_paid_minor: number;
    amount_recovered_minor: number;
    item_count: number;
  }>;
  pagination: {
    limit: number;
    offset: number;
    has_more: boolean;
    next_offset: number | null;
  };
};

const settlementCurrency = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
});

function settlementMoney(amountMinor: number) {
  return settlementCurrency.format(amountMinor / 100);
}

function ProviderSettlementsPage({ actorId }: { actorId: string }) {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorId, setDoctorId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [settlementRevision, setSettlementRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");

    apiRequest<{ doctors: Doctor[] }>("/doctors", {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;

        setDoctors(data.doctors);
        setDoctorId((current) =>
          data.doctors.some((doctor) => doctor.id === current)
            ? current
            : data.doctors[0]?.id ?? "",
        );
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Could not load doctors.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reload]);

  return (
    <div className="settlements-page">
      <section className="panel">
        <div className="panel-heading">
          <h3>Doctor settlements</h3>
          <p>Select a doctor to review recorded settlements.</p>
        </div>

        {loading ? (
          <p role="status">Loading doctors…</p>
        ) : error ? (
          <>
            <p className="error-message" role="alert">{error}</p>
            <button
              className="secondary-button"
              onClick={() => setReload((value) => value + 1)}
            >
              Retry
            </button>
          </>
        ) : doctors.length === 0 ? (
          <p className="empty-state">No doctors are available.</p>
        ) : (
          <div className="field">
            <label htmlFor="settlement-doctor">Doctor</label>
            <select
              id="settlement-doctor"
              value={doctorId}
              onChange={(event) => setDoctorId(event.target.value)}
            >
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctorName(doctor)}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {!loading && !error && doctorId && (
        <div key={doctorId} className="settlements-page">
          <DoctorSessionSettlementPanel
            doctorId={doctorId}
            actorId={actorId}
            onRecorded={() => setSettlementRevision((value) => value + 1)}
          />
          <DoctorAdjustmentBalancePanel
            key={`adjustments-${settlementRevision}`}
            doctorId={doctorId}
            actorId={actorId}
          />
          <DoctorSettlementHistoryPanel
            key={`history-${settlementRevision}`}
            doctorId={doctorId}
          />
        </div>
      )}
    </div>
  );
}

function DoctorSettlementHistoryPanel({ doctorId }: { doctorId: string }) {
  const pageSize = 5;
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<DoctorSettlementHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSettlementId, setSelectedSettlementId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);

    const params = new URLSearchParams({
      limit: String(pageSize),
      offset: String(offset),
    });

    apiRequest<DoctorSettlementHistory>(
      `/doctor-sessions/doctors/${doctorId}/settlements?${params}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Could not load settlements.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [doctorId, offset, reload]);

  const showingCurrentPage = data?.pagination.offset === offset;
  const busy = loading || (!error && !showingCurrentPage);

  return (
    <section className="panel">
      <div className="settlement-toolbar">
        <h3>Settlement history</h3>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => setReload((value) => value + 1)}
        >
          {busy ? "Loading…" : "Refresh"}
        </button>
      </div>

      {error ? (
        <p className="error-message" role="alert">{error}</p>
      ) : busy ? (
        <p className="empty-state" role="status">Loading settlements…</p>
      ) : data && data.settlements.length === 0 ? (
        <p className="empty-state">No settlements on this page.</p>
      ) : data && (
        <div className="settlement-table-wrap">
          <table className="settlement-table">
            <caption>Recorded settlements for {data.doctor.full_name}</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">Status</th>
                <th scope="col">Entitlement</th>
                <th scope="col">Paid</th>
                <th scope="col">Deducted</th>
                <th scope="col">Items</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.settlements.map((settlement) => (
                <tr key={settlement.id}>
                  <td>
                    {settlement.period_start}
                    {settlement.period_end !== settlement.period_start &&
                      ` – ${settlement.period_end}`}
                    <small className="settlement-record-id">
                      {settlement.id}
                    </small>
                  </td>
                  <td>{settlement.status}</td>
                  <td>{settlementMoney(settlement.amount_due_minor)}</td>
                  <td>{settlementMoney(settlement.amount_paid_minor)}</td>
                  <td>{settlementMoney(settlement.amount_recovered_minor)}</td>
                  <td>{settlement.item_count}</td>
                  <td>
                    <button
                      className="secondary-button settlement-detail-button"
                      aria-expanded={selectedSettlementId === settlement.id}
                      aria-controls="settlement-details"
                      onClick={() => setSelectedSettlementId(settlement.id)}
                    >
                      View details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="settlement-pagination">
        <button
          className="secondary-button"
          disabled={busy || offset === 0}
          onClick={() => setOffset((value) => Math.max(0, value - pageSize))}
        >
          Previous
        </button>
        <span>Page {Math.floor(offset / pageSize) + 1}</span>
        <button
          className="secondary-button"
          disabled={busy || !!error || !data?.pagination.has_more}
          onClick={() => {
            if (data?.pagination.next_offset != null) {
              setOffset(data.pagination.next_offset);
            }
          }}
        >
          Next
        </button>
      </div>
      {selectedSettlementId && (
        <DoctorSettlementDetails
          key={selectedSettlementId}
          doctorId={doctorId}
          settlementId={selectedSettlementId}
          onClose={() => setSelectedSettlementId("")}
        />
      )}
    </section>
  );
}

type DoctorSettlementDetailsResponse = {
  settlement: {
    id: string;
    doctor_name: string;
    period_start: string;
    period_end: string;
    status: string;
    amount_due_minor: number;
    amount_paid_minor: number;
    amount_recovered_minor: number;
  };
  items: Array<{
    id: string;
    invoice_number: string;
    description: string;
    queue_number: number | null;
    settled_amount_minor: number;
  }>;
  payouts: Array<{
    id: string;
    amount_minor: number;
    method: string;
    reference: string | null;
    cash_session_id: string | null;
  }>;
  deductions: Array<{
    recovery_id: string;
    adjustment_id: string;
    source_settlement_id: string;
    refund_id: string;
    amount_minor: number;
  }>;
};

function DoctorSettlementDetails({
  doctorId,
  settlementId,
  onClose,
}: {
  doctorId: string;
  settlementId: string;
  onClose: () => void;
}) {
  const [data, setData] =
    useState<DoctorSettlementDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);

    apiRequest<DoctorSettlementDetailsResponse>(
      `/doctor-sessions/doctors/${doctorId}/settlements/${settlementId}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load settlement details.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [doctorId, settlementId, reload]);

  return (
    <section
      id="settlement-details"
      className="settlement-details"
      aria-labelledby="settlement-details-heading"
      aria-busy={loading}
    >
      <div className="settlement-toolbar">
        <h3 id="settlement-details-heading">Settlement details</h3>
        <button className="secondary-button" onClick={onClose}>
          Close details
        </button>
      </div>

      {loading ? (
        <p role="status">Loading settlement details…</p>
      ) : error ? (
        <>
          <p className="error-message" role="alert">{error}</p>
          <button
            className="secondary-button"
            onClick={() => setReload((value) => value + 1)}
          >
            Retry
          </button>
        </>
      ) : data && (
        <>
          <p>
            <strong>{data.settlement.doctor_name}</strong>
            {" · "}
            {data.settlement.period_start}
            {data.settlement.period_end !== data.settlement.period_start &&
              ` – ${data.settlement.period_end}`}
            {" · "}
            {data.settlement.status}
          </p>
          <p className="settlement-record-id">{data.settlement.id}</p>

          <dl className="settlement-amounts">
            <div>
              <dt>Entitlement settled</dt>
              <dd>{settlementMoney(data.settlement.amount_due_minor)}</dd>
            </div>
            <div>
              <dt>Actual payment</dt>
              <dd>{settlementMoney(data.settlement.amount_paid_minor)}</dd>
            </div>
            <div>
              <dt>Recovered through deductions</dt>
              <dd>{settlementMoney(data.settlement.amount_recovered_minor)}</dd>
            </div>
          </dl>

          <h4>Invoice items</h4>
          {data.items.length === 0 ? (
            <p>No invoice items are linked to this settlement.</p>
          ) : (
            <div className="settlement-table-wrap">
              <table className="settlement-table">
                <thead>
                  <tr>
                    <th scope="col">Invoice</th>
                    <th scope="col">Service</th>
                    <th scope="col">Queue</th>
                    <th scope="col">Settled amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.invoice_number}</td>
                      <td>{item.description}</td>
                      <td>{item.queue_number ?? "—"}</td>
                      <td>{settlementMoney(item.settled_amount_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h4>Payments</h4>
          {data.payouts.length === 0 ? (
            <p>No payment was recorded for this settlement.</p>
          ) : (
            <div className="settlement-table-wrap">
              <table className="settlement-table">
                <thead>
                  <tr>
                    <th scope="col">Method</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Cash drawer</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payouts.map((payout) => (
                    <tr key={payout.id}>
                      <td>{statusLabel(payout.method)}</td>
                      <td>{payout.reference ?? "—"}</td>
                      <td>{settlementMoney(payout.amount_minor)}</td>
                      <td className="settlement-reference">
                        {payout.cash_session_id ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h4>Deductions applied to this settlement</h4>
          {data.deductions.length === 0 ? (
            <p>No deductions were applied.</p>
          ) : (
            <ul className="settlement-deductions">
              {data.deductions.map((deduction) => (
                <li key={`${deduction.recovery_id}-${deduction.adjustment_id}`}>
                  <strong>{settlementMoney(deduction.amount_minor)}</strong>
                  <dl>
                    <dt>Adjustment</dt>
                    <dd>{deduction.adjustment_id}</dd>
                    <dt>Original settlement</dt>
                    <dd>{deduction.source_settlement_id}</dd>
                    <dt>Patient refund</dt>
                    <dd>{deduction.refund_id}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

type DoctorAdjustmentBalanceResponse = {
  doctor_id: string;
  adjustments: Array<{
    adjustment_id: string;
    settlement_id: string;
    refund_id: string;
    adjustment_minor: number;
    recovered_minor: number;
    remaining_minor: number;
    status: "PENDING" | "APPLIED" | "CANCELLED";
  }>;
  outstanding_adjustment_minor: number;
};

function DoctorAdjustmentBalancePanel({
  doctorId,
  actorId,
}: {
  doctorId: string;
  actorId: string;
}) {
  const [data, setData] =
    useState<DoctorAdjustmentBalanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);

    apiRequest<DoctorAdjustmentBalanceResponse>(
      `/doctor-sessions/doctors/${doctorId}/adjustment-balance`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load adjustment balances.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [doctorId, reload]);

  return (
    <section className="panel" aria-busy={loading}>
      <div className="settlement-toolbar">
        <div className="panel-heading">
          <h3>Refund adjustments</h3>
          <p>Doctor entitlement reductions and their recovery balances.</p>
        </div>
        <button
          className="secondary-button"
          disabled={loading}
          onClick={() => setReload((value) => value + 1)}
        >
          {loading ? "Loading…" : "Refresh adjustments"}
        </button>
      </div>

      {loading ? (
        <p role="status">Loading adjustments…</p>
      ) : error ? (
        <p className="error-message" role="alert">{error}</p>
      ) : data && (
        <>
          <dl className="settlement-amounts">
            <div>
              <dt>Outstanding recovery</dt>
              <dd>{settlementMoney(data.outstanding_adjustment_minor)}</dd>
            </div>
          </dl>

          <DoctorAdjustmentRepaymentForm
            doctorId={doctorId}
            actorId={actorId}
            adjustments={data.adjustments}
            onRecorded={() => setReload((value) => value + 1)}
          />

          {data.adjustments.length === 0 ? (
            <p className="empty-state">No refund adjustments for this doctor.</p>
          ) : (
            <div className="settlement-table-wrap">
              <table className="settlement-table">
                <caption>Adjustment history for the selected doctor</caption>
                <thead>
                  <tr>
                    <th scope="col">Adjustment</th>
                    <th scope="col">Status</th>
                    <th scope="col">Original amount</th>
                    <th scope="col">Recovered</th>
                    <th scope="col">Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {data.adjustments.map((adjustment) => (
                    <tr key={adjustment.adjustment_id}>
                      <td className="settlement-reference">
                        {adjustment.adjustment_id}
                        <small className="settlement-record-id">
                          Refund {adjustment.refund_id}
                        </small>
                      </td>
                      <td>{adjustment.status}</td>
                      <td>{settlementMoney(adjustment.adjustment_minor)}</td>
                      <td>{settlementMoney(adjustment.recovered_minor)}</td>
                      <td>{settlementMoney(adjustment.remaining_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

type DoctorRepaymentRequest = {
  request_key: string;
  adjustment_id: string;
  amount_minor: number;
  method: "CASH" | "BANK_TRANSFER" | "QR";
  reference: string;
};

function DoctorAdjustmentRepaymentForm({
  doctorId,
  actorId,
  adjustments,
  onRecorded,
}: {
  doctorId: string;
  actorId: string;
  adjustments: DoctorAdjustmentBalanceResponse["adjustments"];
  onRecorded: () => void;
}) {
  const storageKey = `pos-doctor-repayment:${actorId}:${doctorId}`;
  const [pending, setPending] = useState<DoctorRepaymentRequest | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [adjustmentId, setAdjustmentId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] =
    useState<DoctorRepaymentRequest["method"]>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);

      if (saved) {
        const request = JSON.parse(saved) as DoctorRepaymentRequest;

        if (
          typeof request.request_key !== "string" ||
          typeof request.adjustment_id !== "string" ||
          !Number.isSafeInteger(request.amount_minor) ||
          request.amount_minor <= 0 ||
          !["CASH", "BANK_TRANSFER", "QR"].includes(request.method) ||
          typeof request.reference !== "string" ||
          !request.reference.trim()
        ) {
          throw new Error("Invalid saved repayment.");
        }

        setPending(request);
      }
    } catch {
      setStorageError(
        "The saved repayment could not be read. Resolve it before recording another repayment for this doctor.",
      );
    } finally {
      setReady(true);
    }
  }, [storageKey]);

  const eligible = adjustments.filter(
    (adjustment) =>
      adjustment.status === "PENDING" && adjustment.remaining_minor > 0,
  );
  const selected = eligible.find(
    (adjustment) => adjustment.adjustment_id === adjustmentId,
  );

  async function sendRepayment(request: DoctorRepaymentRequest) {
    if (inFlight.current) return;

    inFlight.current = true;
    setSaving(true);
    setError("");

    try {
      await apiRequest<{ recovery: { id: string }; replayed: boolean }>(
        `/doctor-sessions/doctors/${doctorId}/adjustment-repayments`,
        {
          method: "POST",
          body: JSON.stringify(request),
        },
      );

      localStorage.removeItem(storageKey);
      setPending(null);
      setAmount("");
      setReference("");
      setAdjustmentId("");
      onRecorded();
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        err.status === 409 &&
        err.code === "CASH_SESSION_REQUIRED"
      ) {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          setError(
            "The server rejected this repayment because no drawer is open. " +
            "The saved request could not be cleared. Retry after opening a drawer.",
          );
          return;
        }

        setPending(null);
        setAdjustmentId(request.adjustment_id);
        setAmount((request.amount_minor / 100).toFixed(2));
        setMethod(request.method);
        setReference(request.reference);
        setError(
          "No repayment was recorded because no cash drawer is open. " +
          "Open a drawer or correct the payment method, then submit again.",
        );
        return;
      }

      setError(
        `${err instanceof Error ? err.message : "Could not confirm repayment."} ` +
        "The saved request is retained. Retry it to confirm the result.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || pending) return;

    const text = amount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
      setError("Enter an amount with at most two decimal places.");
      return;
    }

    const [whole, fraction = ""] = text.split(".");
    const amountMinor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

    if (
      !Number.isSafeInteger(amountMinor) ||
      amountMinor <= 0 ||
      !selected ||
      amountMinor > selected.remaining_minor
    ) {
      setError("Enter a positive amount within the selected adjustment's remaining balance.");
      return;
    }

    try {
      const request: DoctorRepaymentRequest = {
        request_key: crypto.randomUUID(),
        adjustment_id: selected.adjustment_id,
        amount_minor: amountMinor,
        method,
        reference: reference.trim(),
      };

      localStorage.setItem(storageKey, JSON.stringify(request));
      setPending(request);
      void sendRepayment(request);
    } catch {
      setError("Could not save the repayment request in this browser. No request was sent.");
    }
  }

  if (!ready) return <p role="status">Checking saved repayments…</p>;

  if (storageError) {
    return <p className="error-message" role="alert">{storageError}</p>;
  }

  if (pending) {
    return (
      <div className="booking-form">
        <h4>Repayment awaiting confirmation</h4>
        <p>
          {settlementMoney(pending.amount_minor)}
          {" · "}{statusLabel(pending.method)}
          {" · "}{pending.reference}
        </p>
        <p className="settlement-record-id">
          Adjustment {pending.adjustment_id}
        </p>
        <p>
          Retry this saved request to confirm its result. The same request key
          prevents a second recovery.
        </p>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button
          type="button"
          className="primary-action"
          disabled={saving}
          onClick={() => void sendRepayment(pending)}
        >
          {saving ? "Confirming…" : "Retry saved repayment"}
        </button>
      </div>
    );
  }

  if (eligible.length === 0) return null;

  return (
    <form className="booking-form" onSubmit={submit}>
      <h4>Record money received from the doctor</h4>

      <div className="field">
        <label htmlFor="repayment-adjustment">Adjustment</label>
        <select
          id="repayment-adjustment"
          value={adjustmentId}
          onChange={(event) => {
            setAdjustmentId(event.target.value);
            setAmount("");
            setError("");
          }}
          required
        >
          <option value="">Select an adjustment</option>
          {eligible.map((adjustment) => (
            <option
              key={adjustment.adjustment_id}
              value={adjustment.adjustment_id}
            >
              {adjustment.adjustment_id} — remaining{" "}
              {settlementMoney(adjustment.remaining_minor)}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-grid">
        <div className="field">
          <label htmlFor="repayment-amount">Amount received (LKR)</label>
          <input
            id="repayment-amount"
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="2.00"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="repayment-method">Method</label>
          <select
            id="repayment-method"
            value={method}
            onChange={(event) =>
              setMethod(event.target.value as DoctorRepaymentRequest["method"])
            }
          >
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="CASH">Cash</option>
            <option value="QR">QR</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="repayment-reference">Reference</label>
        <input
          id="repayment-reference"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          maxLength={200}
          required
        />
      </div>

      {error && <p className="error-message" role="alert">{error}</p>}

      <button className="primary-action" type="submit" disabled={saving}>
        {saving ? "Recording…" : "Record repayment"}
      </button>
    </form>
  );
}

type SettlementDoctorSession = {
  id: string;
  session_date: string;
  start_time: string;
  end_time: string;
  status: string;
  appointment_count: number;
};

function DoctorSessionSettlementPanel({
  doctorId,
  actorId,
  onRecorded,
}: {
  doctorId: string;
  actorId: string;
  onRecorded: () => void;
}) {
  const [date, setDate] = useState(localDateString());
  const [sessions, setSessions] = useState<SettlementDoctorSession[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setSessions([]);
    setSessionId("");
    setError("");

    if (!date) {
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);

    const params = new URLSearchParams({ doctorId, date });

    apiRequest<{ sessions: SettlementDoctorSession[] }>(
      `/doctor-sessions?${params}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (controller.signal.aborted) return;

        setSessions(response.sessions);
        setSessionId(
          response.sessions.find((session) => session.status === "COMPLETED")
            ?.id ?? "",
        );
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Could not load sessions.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [doctorId, date, reload]);

  const selected = sessions.find((session) => session.id === sessionId);

  return (
    <section className="panel" aria-busy={loading}>
      <div className="settlement-toolbar">
        <div className="panel-heading">
          <h3>Settle a doctor session</h3>
          <p>Select a date and completed session.</p>
        </div>
        <button
          className="secondary-button"
          disabled={loading || !date}
          onClick={() => setReload((value) => value + 1)}
        >
          Refresh sessions
        </button>
      </div>

      <div className="filter-grid">
        <div className="field">
          <label htmlFor="settlement-session-date">Session date</label>
          <input
            id="settlement-session-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setSessionId("");
              setSessions([]);
            }}
          />
        </div>

        <div className="field">
          <label htmlFor="settlement-session">Session</label>
          <select
            id="settlement-session"
            value={sessionId}
            disabled={loading || !date || sessions.length === 0}
            onChange={(event) => setSessionId(event.target.value)}
          >
            <option value="">Select a completed session</option>
            {sessions.map((session) => (
              <option
                key={session.id}
                value={session.id}
                disabled={session.status !== "COMPLETED"}
              >
                {session.start_time}–{session.end_time}
                {" · "}{session.status}
                {" · "}{session.appointment_count} appointments
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <p className="error-message" role="alert">{error}</p>
      ) : loading ? (
        <p role="status">Loading sessions…</p>
      ) : !date ? (
        <p className="empty-state">Choose a session date.</p>
      ) : sessions.length === 0 ? (
        <p className="empty-state">No doctor sessions for this date.</p>
      ) : !selected ? (
        <p className="empty-state">
          Select a completed session. Other session statuses cannot be settled.
        </p>
      ) : (
        <div>
          <p className="settlement-record-id">
            Selected session {selected.id}
          </p>
          <DoctorSessionSettlementPreview
            key={selected.id}
            sessionId={selected.id}
            doctorId={doctorId}
            actorId={actorId}
            onRecorded={onRecorded}
          />
        </div>
      )}
    </section>
  );
}

type DoctorSessionPreviewResponse = {
  session: {
    id: string;
    doctor_id: string;
    session_date: string;
    status: string;
  };
  unsettled_items: SessionPreviewItem[];
  already_settled_items: SessionPreviewItem[];
  unsettled_entitlement_minor: number;
  unlinked_appointments: Array<{
    id: string;
    queue_number: number;
    status: string;
  }>;
  unresolved_refund_item_ids: string[];
  review_required: boolean;
  ready_for_payout: boolean;
};

type SessionPreviewItem = {
  invoice_item_id: string;
  invoice_number: string;
  queue_number: number;
  doctor_fee_minor: number;
  provider_reduction_minor: number;
  entitlement_minor: number;
  settled_amount_minor: number | null;
};

function DoctorSessionSettlementPreview({
  sessionId,
  doctorId,
  actorId,
  onRecorded,
}: {
  sessionId: string;
  doctorId: string;
  actorId: string;
  onRecorded: () => void;
}) {
  const [data, setData] =
    useState<DoctorSessionPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);

    apiRequest<DoctorSessionPreviewResponse>(
      `/doctor-sessions/${sessionId}/settlement-preview`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load settlement preview.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [sessionId, reload]);

  return (
    <section className="settlement-details" aria-busy={loading}>
      <div className="settlement-toolbar">
        <h3>Session settlement preview</h3>
        <button
          className="secondary-button"
          disabled={loading}
          onClick={() => setReload((value) => value + 1)}
        >
          Refresh preview
        </button>
      </div>

      {loading ? (
        <p role="status">Loading preview…</p>
      ) : error ? (
        <p className="error-message" role="alert">{error}</p>
      ) : data && (
        <>
          <dl className="settlement-amounts">
            <div>
              <dt>Unsettled entitlement</dt>
              <dd>{settlementMoney(data.unsettled_entitlement_minor)}</dd>
            </div>
            <div>
              <dt>Unsettled invoice items</dt>
              <dd>{data.unsettled_items.length}</dd>
            </div>
            <div>
              <dt>Already-settled invoice items</dt>
              <dd>{data.already_settled_items.length}</dd>
            </div>
          </dl>

          <p role="status">
            {data.review_required
              ? "Review is required before recording a settlement."
              : data.ready_for_payout
                ? "This session has entitlement available to settle."
                : "This session has no payable unsettled entitlement."}
          </p>

          {data.unlinked_appointments.length > 0 && (
            <div className="notice">
              <strong>Appointments require session assignment</strong>
              <ul>
                {data.unlinked_appointments.map((appointment) => (
                  <li key={appointment.id}>
                    Queue {appointment.queue_number}
                    {" · "}{statusLabel(appointment.status)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.unresolved_refund_item_ids.length > 0 && (
            <div className="notice">
              <strong>Refund provider allocations require review</strong>
              <ul>
                {data.unresolved_refund_item_ids.map((itemId) => (
                  <li key={itemId} className="settlement-reference">
                    Invoice item {itemId}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h4>Unsettled invoice items</h4>
          <SessionPreviewItemsTable items={data.unsettled_items} />

          <h4>Already-settled invoice items</h4>
          <SessionPreviewItemsTable items={data.already_settled_items} />
        </>
      )}
      <DoctorSessionPayoutForm
        doctorId={doctorId}
        actorId={actorId}
        sessionId={sessionId}
        preview={loading || error ? null : data}
        onRecorded={() => {
          setReload((value) => value + 1);
          onRecorded();
        }}
      />
    </section>
  );
}

function SessionPreviewItemsTable({
  items,
}: {
  items: SessionPreviewItem[];
}) {
  if (items.length === 0) {
    return <p>No invoice items in this group.</p>;
  }

  return (
    <div className="settlement-table-wrap">
      <table className="settlement-table">
        <thead>
          <tr>
            <th scope="col">Invoice</th>
            <th scope="col">Queue</th>
            <th scope="col">Doctor fee</th>
            <th scope="col">Refund reductions</th>
            <th scope="col">Current entitlement</th>
            <th scope="col">Previously settled</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.invoice_item_id}>
              <td className="settlement-reference">{item.invoice_number}</td>
              <td>{item.queue_number}</td>
              <td>{settlementMoney(item.doctor_fee_minor)}</td>
              <td>{settlementMoney(item.provider_reduction_minor)}</td>
              <td>{settlementMoney(item.entitlement_minor)}</td>
              <td>
                {item.settled_amount_minor === null
                  ? "—"
                  : settlementMoney(item.settled_amount_minor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type DoctorSessionPayoutRequest = {
  request_key: string;
  expected_amount_minor: number;
  method: "BANK_TRANSFER" | "CASH" | "QR";
  reference: string;
  deductions: Array<{
    adjustment_id: string;
    amount_minor: number;
  }>;
};

function payoutInputMinor(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;

  const [whole, fraction = ""] = text.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  return Number.isSafeInteger(minor) && minor >= 0 ? minor : null;
}

function isSavedDoctorPayout(
  value: unknown,
): value is DoctorSessionPayoutRequest {
  if (!value || typeof value !== "object") return false;

  const request = value as DoctorSessionPayoutRequest;
  if (
    typeof request.request_key !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      request.request_key,
    ) ||
    !Number.isSafeInteger(request.expected_amount_minor) ||
    request.expected_amount_minor <= 0 ||
    !["BANK_TRANSFER", "CASH", "QR"].includes(request.method) ||
    typeof request.reference !== "string" ||
    !request.reference.trim() ||
    request.reference.length > 200 ||
    !Array.isArray(request.deductions) ||
    request.deductions.length > 100
  ) {
    return false;
  }

  const ids = new Set<string>();
  let total = 0;

  for (const deduction of request.deductions) {
    if (
      !deduction ||
      typeof deduction.adjustment_id !== "string" ||
      !deduction.adjustment_id ||
      ids.has(deduction.adjustment_id) ||
      !Number.isSafeInteger(deduction.amount_minor) ||
      deduction.amount_minor <= 0
    ) {
      return false;
    }

    ids.add(deduction.adjustment_id);
    total += deduction.amount_minor;
    if (!Number.isSafeInteger(total)) return false;
  }

  return total <= request.expected_amount_minor;
}

function DoctorSessionPayoutForm({
  doctorId,
  actorId,
  sessionId,
  preview,
  onRecorded,
}: {
  doctorId: string;
  actorId: string;
  sessionId: string;
  preview: DoctorSessionPreviewResponse | null;
  onRecorded: () => void;
}) {
  const storageKey = `pos-doctor-payout:${actorId}:${doctorId}:${sessionId}`;

  const [pending, setPending] =
    useState<DoctorSessionPayoutRequest | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [balances, setBalances] =
    useState<DoctorAdjustmentBalanceResponse | null>(null);
  const [balanceError, setBalanceError] = useState("");
  const [balanceReload, setBalanceReload] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [method, setMethod] =
    useState<DoctorSessionPayoutRequest["method"]>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const inFlight = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);

      if (saved) {
        const request: unknown = JSON.parse(saved);
        if (!isSavedDoctorPayout(request)) {
          throw new Error("Invalid saved payout.");
        }
        setPending(request);
      }
    } catch {
      setStorageError(
        "The saved payout could not be read. Resolve it before recording another payout for this session.",
      );
    } finally {
      setReady(true);
    }
  }, [storageKey]);

  useEffect(() => {
    const controller = new AbortController();
    setBalances(null);
    setBalanceError("");

    apiRequest<DoctorAdjustmentBalanceResponse>(
      `/doctor-sessions/doctors/${doctorId}/adjustment-balance`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!controller.signal.aborted) setBalances(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setBalanceError(
            err instanceof Error
              ? err.message
              : "Could not load deduction balances.",
          );
        }
      });

    return () => controller.abort();
  }, [doctorId, balanceReload]);

  const eligible = balances?.adjustments.filter(
    (adjustment) =>
      adjustment.status === "PENDING" && adjustment.remaining_minor > 0,
  ) ?? [];

  const gross = preview?.unsettled_entitlement_minor ?? 0;
  const deductions: DoctorSessionPayoutRequest["deductions"] = [];
  let deductionError = "";

  for (const adjustment of eligible) {
    const text = amounts[adjustment.adjustment_id]?.trim() ?? "";
    if (!text) continue;

    const amountMinor = payoutInputMinor(text);

    if (
      amountMinor === null ||
      amountMinor > adjustment.remaining_minor
    ) {
      deductionError =
        "Each deduction must be within its remaining balance and use at most two decimal places.";
      break;
    }

    if (amountMinor > 0) {
      deductions.push({
        adjustment_id: adjustment.adjustment_id,
        amount_minor: amountMinor,
      });
    }
  }

  const deducted = deductions.reduce(
    (total, deduction) => total + deduction.amount_minor,
    0,
  );

  if (
    !Number.isSafeInteger(deducted) ||
    deducted > gross ||
    deductions.length > 100
  ) {
    deductionError = "Total deductions cannot exceed the entitlement.";
  }

  async function sendPayout(request: DoctorSessionPayoutRequest) {
    if (inFlight.current) return;

    inFlight.current = true;
    setSaving(true);
    setError("");

    let confirmed = false;

    try {
      const response = await apiRequest<{
        settlement: {
          settlement_id: string;
          doctor_session_id: string;
          gross_amount_minor: number;
          recovered_amount_minor: number;
        };
        replayed: boolean;
      }>(`/doctor-sessions/${sessionId}/payouts`, {
        method: "POST",
        body: JSON.stringify(request),
      });

      const expectedRecovered = request.deductions.reduce(
        (total, deduction) => total + deduction.amount_minor,
        0,
      );

      if (
        !response.settlement?.settlement_id ||
        response.settlement.doctor_session_id !== sessionId ||
        response.settlement.gross_amount_minor !==
          request.expected_amount_minor ||
        response.settlement.recovered_amount_minor !== expectedRecovered ||
        typeof response.replayed !== "boolean"
      ) {
        throw new Error("The server response could not be verified.");
      }

      confirmed = true;
      setReceipt(
        `Settlement ${response.settlement.settlement_id} confirmed. ` +
        `Payment ${settlementMoney(
          request.expected_amount_minor - expectedRecovered,
        )}; deductions ${settlementMoney(expectedRecovered)}.`,
      );

      localStorage.removeItem(storageKey);
      setPending(null);
      setAmounts({});
      setReference("");
    } catch (err) {
      setError(
        `${err instanceof Error ? err.message : "Could not confirm payout."} ` +
        "The saved request is retained. Retry the same request to confirm its result.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }

    if (confirmed) {
      setBalanceReload((value) => value + 1);
      onRecorded();
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || pending || receipt) return;

    if (
      !preview ||
      preview.session.id !== sessionId ||
      preview.session.doctor_id !== doctorId ||
      preview.session.status !== "COMPLETED" ||
      preview.review_required ||
      !preview.ready_for_payout ||
      !Number.isSafeInteger(gross) ||
      gross <= 0 ||
      !balances ||
      balances.doctor_id !== doctorId ||
      deductionError
    ) {
      setError(deductionError || "Refresh the preview and deduction balances.");
      return;
    }

    if (!reference.trim()) {
      setError("Enter a payment or settlement reference.");
      return;
    }

    try {
      // Another mounted copy may already have saved this session's request.
      const existing = localStorage.getItem(storageKey);
      if (existing) {
        const saved: unknown = JSON.parse(existing);
        if (!isSavedDoctorPayout(saved)) {
          throw new Error("Invalid saved payout.");
        }
        setPending(saved);
        setError("A saved payout exists. Retry it to confirm its result.");
        return;
      }

      const request: DoctorSessionPayoutRequest = {
        request_key: crypto.randomUUID(),
        expected_amount_minor: gross,
        method,
        reference: reference.trim(),
        deductions: [...deductions].sort((a, b) =>
          a.adjustment_id.localeCompare(b.adjustment_id),
        ),
      };

      localStorage.setItem(storageKey, JSON.stringify(request));
      setPending(request);
      void sendPayout(request);
    } catch {
      setStorageError(
        "The payout request could not be safely saved or read. No new request was sent.",
      );
    }
  }

  if (!ready) return <p role="status">Checking saved payouts…</p>;

  if (storageError) {
    return <p className="error-message" role="alert">{storageError}</p>;
  }

  if (pending) {
    const recovered = pending.deductions.reduce(
      (total, deduction) => total + deduction.amount_minor,
      0,
    );

    return (
      <div className="booking-form">
        <h4>Payout awaiting confirmation</h4>
        <p>Entitlement {settlementMoney(pending.expected_amount_minor)}</p>
        <p>Deductions {settlementMoney(recovered)}</p>
        <p>
          Payment {settlementMoney(pending.expected_amount_minor - recovered)}
          {" · "}{statusLabel(pending.method)}
          {" · "}{pending.reference}
        </p>
        <p className="settlement-record-id">Session {sessionId}</p>
        <p>
          Retry this saved request to confirm its result. Its original request
          key is reused to prevent a second settlement.
        </p>
        {receipt && <p role="status">{receipt}</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        <button
          type="button"
          className="primary-action"
          disabled={saving}
          onClick={() => void sendPayout(pending)}
        >
          {saving ? "Confirming…" : "Retry saved payout"}
        </button>
      </div>
    );
  }

  if (receipt) {
    return <p className="success-message" role="status">{receipt}</p>;
  }

  if (!preview?.ready_for_payout || preview.review_required) return null;

  return (
    <form className="booking-form" onSubmit={submit}>
      <h4>Record doctor settlement</h4>

      <div className="settlement-toolbar">
        <p>Enter only the deductions you want to apply to this settlement.</p>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setBalances(null);
            setAmounts({});
            setBalanceReload((value) => value + 1);
          }}
        >
          Refresh deduction balances
        </button>
      </div>

      {balanceError ? (
        <p className="error-message" role="alert">{balanceError}</p>
      ) : !balances ? (
        <p role="status">Loading deduction balances…</p>
      ) : eligible.length === 0 ? (
        <p>No outstanding adjustments are available for deduction.</p>
      ) : eligible.map((adjustment) => (
        <div className="field" key={adjustment.adjustment_id}>
          <label htmlFor={`payout-deduction-${adjustment.adjustment_id}`}>
            Adjustment {adjustment.adjustment_id}
            {" — remaining "}{settlementMoney(adjustment.remaining_minor)}
          </label>
          <input
            id={`payout-deduction-${adjustment.adjustment_id}`}
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amounts[adjustment.adjustment_id] ?? ""}
            onChange={(event) => {
              setAmounts((current) => ({
                ...current,
                [adjustment.adjustment_id]: event.target.value,
              }));
              setError("");
            }}
          />
        </div>
      ))}

      <dl className="settlement-amounts">
        <div>
          <dt>Entitlement to settle</dt>
          <dd>{settlementMoney(gross)}</dd>
        </div>
        <div>
          <dt>Adjustment deductions</dt>
          <dd>{deductionError ? "Check amounts" : settlementMoney(deducted)}</dd>
        </div>
        <div>
          <dt>Payment to doctor</dt>
          <dd>{deductionError ? "Check amounts" : settlementMoney(gross - deducted)}</dd>
        </div>
      </dl>

      {!deductionError && gross === deducted && (
        <p>The deductions cover the entitlement. No payment will be recorded.</p>
      )}

      <div className="field">
        <label htmlFor="session-payout-method">Payment method</label>
        <select
          id="session-payout-method"
          value={method}
          onChange={(event) =>
            setMethod(event.target.value as DoctorSessionPayoutRequest["method"])
          }
        >
          <option value="BANK_TRANSFER">Bank transfer</option>
          <option value="CASH">Cash</option>
          <option value="QR">QR</option>
        </select>
      </div>

      <div className="field">
        <label htmlFor="session-payout-reference">Settlement reference</label>
        <input
          id="session-payout-reference"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          maxLength={200}
          required
        />
      </div>

      {(deductionError || error) && (
        <p className="error-message" role="alert">
          {deductionError || error}
        </p>
      )}

      <button
        type="submit"
        className="primary-action"
        disabled={saving || !balances || !!balanceError || !!deductionError}
      >
        {saving ? "Recording…" : "Record settlement"}
      </button>
    </form>
  );
}

type AppointmentInvoiceResponse = {
  invoice: {
    id: string;
    invoice_number: string;
    patient_name: string;
    patient_phone: string;
    appointment_id: string;
    status: string;
    subtotal_minor: number;
    discount_minor: number;
    total_minor: number;
    items: Array<{
      id: string;
      description: string;
      doctor_name: string | null;
      quantity: number;
      unit_price_minor: number;
      line_total_minor: number;
    }>;
  } | null;
  payments: Array<{
    id: string;
    amount_minor: number;
    method: string;
    reference: string | null;
    status: string;
    paid_at: string;
    refunded_minor: number;
    remaining_refundable_minor: number;
  }>;
  refunds: Array<{
    id: string;
    payment_id: string;
    amount_minor: number;
    reason: string;
    refund_method: string;
  }>;
  balance: {
    received_minor: number;
    refunded_minor: number;
    net_paid_minor: number;
    outstanding_minor: number;
  } | null;
  provider_refund_items: Array<{
    invoice_item_id: string;
    description: string;
    doctor_name: string | null;
    lab_provider_name: string | null;
    provider_share_minor: number;
    previously_reduced_minor: number;
    remaining_provider_entitlement_minor: number;
    settlement_id: string | null;
    settlement_status: string | null;
    positive_reduction_supported: number;
  }>;
};

function AppointmentInvoicePanel({
  appointmentId,
  patientId,
  appointmentStatus,
  actorId,
  onClose,
}: {
  appointmentId: string;
  patientId: string;
  appointmentStatus: string;
  actorId: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<AppointmentInvoiceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);

    apiRequest<AppointmentInvoiceResponse>(
      `/invoices/by-appointment/${appointmentId}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!controller.signal.aborted) setData(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Could not load invoice.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [appointmentId, reload]);

  const invoice = data?.invoice;
  const balance = data?.balance;

  return (
    <section className="panel" aria-busy={loading}>
      <div className="settlement-toolbar">
        <h3>Appointment invoice</h3>
        <div>
          <button
            type="button"
            className="secondary-button"
            disabled={loading}
            onClick={() => setReload((value) => value + 1)}
          >
            Refresh invoice
          </button>
          {" "}
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
          >
            Close invoice
          </button>
        </div>
      </div>

      {loading ? (
        <p role="status">Loading invoice…</p>
      ) : error ? (
        <p className="error-message" role="alert">{error}</p>
      ) : data && !invoice ? (
        <div>
          <p>No current invoice exists for this appointment.</p>
          {patientId &&
          ["BOOKED", "ARRIVED", "WAITING", "READY", "IN_CONSULTATION"].includes(
            appointmentStatus,
          ) ? (
            <ConsultationInvoiceCreationForm
              appointmentId={appointmentId}
              patientId={patientId}
              onCreated={() => setReload((value) => value + 1)}
            />
          ) : (
            <p>This appointment is not eligible for invoice creation.</p>
          )}
        </div>
      ) : invoice && balance && data ? (
        <>
          <p>
            <strong>{invoice.invoice_number}</strong>
            {" · "}{statusLabel(invoice.status)}
          </p>
          <p>{invoice.patient_name}{" · "}{invoice.patient_phone}</p>

          <div className="settlement-table-wrap">
            <table className="settlement-table">
              <caption>Invoice items</caption>
              <thead>
                <tr>
                  <th scope="col">Service</th>
                  <th scope="col">Doctor</th>
                  <th scope="col">Quantity</th>
                  <th scope="col">Unit price</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.description}</td>
                    <td>{item.doctor_name ?? "—"}</td>
                    <td>{item.quantity}</td>
                    <td>{settlementMoney(item.unit_price_minor)}</td>
                    <td>{settlementMoney(item.line_total_minor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="settlement-amounts">
            <div>
              <dt>Subtotal</dt>
              <dd>{settlementMoney(invoice.subtotal_minor)}</dd>
            </div>
            <div>
              <dt>Discount</dt>
              <dd>{settlementMoney(invoice.discount_minor)}</dd>
            </div>
            <div>
              <dt>Invoice total</dt>
              <dd>{settlementMoney(invoice.total_minor)}</dd>
            </div>
          </dl>

          <dl className="settlement-amounts">
            <div>
              <dt>Payments received</dt>
              <dd>{settlementMoney(balance.received_minor)}</dd>
            </div>
            <div>
              <dt>Refunded</dt>
              <dd>{settlementMoney(balance.refunded_minor)}</dd>
            </div>
            <div>
              <dt>Outstanding balance</dt>
              <dd>{settlementMoney(balance.outstanding_minor)}</dd>
            </div>
          </dl>
          <p>Net paid: {settlementMoney(balance.net_paid_minor)}</p>
          <InvoicePaymentForm
            key={invoice.id}
            actorId={actorId}
            invoiceId={invoice.id}
            invoiceStatus={invoice.status}
            outstandingMinor={balance.outstanding_minor}
            onRecorded={() => setReload((value) => value + 1)}
          />
          <InvoiceRefundForm
            key={`refund-${invoice.id}`}
            actorId={actorId}
            invoiceId={invoice.id}
            invoiceStatus={invoice.status}
            payments={data.payments}
            providerItems={data.provider_refund_items}
            onRecorded={() => setReload((value) => value + 1)}
          />

          <h4>Payments</h4>
          {data.payments.length === 0 ? (
            <p>No payments recorded.</p>
          ) : (
            <div className="settlement-table-wrap">
              <table className="settlement-table">
                <thead>
                  <tr>
                    <th scope="col">Recorded at</th>
                    <th scope="col">Method</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Status</th>
                    <th scope="col">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.paid_at}</td>
                      <td>{statusLabel(payment.method)}</td>
                      <td className="settlement-reference">
                        {payment.reference ?? "—"}
                      </td>
                      <td>{statusLabel(payment.status)}</td>
                      <td>{settlementMoney(payment.amount_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h4>Refunds</h4>
          {data.refunds.length === 0 ? (
            <p>No refunds recorded.</p>
          ) : (
            <div className="settlement-table-wrap">
              <table className="settlement-table">
                <thead>
                  <tr>
                    <th scope="col">Method</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.refunds.map((refund) => (
                    <tr key={refund.id}>
                      <td>{statusLabel(refund.refund_method)}</td>
                      <td className="settlement-reference">{refund.reason}</td>
                      <td>{settlementMoney(refund.amount_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

type ConsultationInvoiceService = {
  id: string;
  name: string;
  service_type: string;
  default_price_minor: number;
  is_active: number | boolean;
};

function ConsultationInvoiceCreationForm({
  appointmentId,
  patientId,
  onCreated,
}: {
  appointmentId: string;
  patientId: string;
  onCreated: () => void;
}) {
  const [services, setServices] = useState<ConsultationInvoiceService[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    setServices([]);
    setServiceId("");

    apiRequest<{ services: ConsultationInvoiceService[] }>("/services", {
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted) return;

        const available = response.services.filter(
          (service) =>
            service.service_type === "CONSULTATION" &&
            (service.is_active === 1 || service.is_active === true) &&
            service.default_price_minor > 0,
        );

        setServices(available);
        if (available.length === 1) setServiceId(available[0]!.id);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(
            err instanceof Error ? err.message : "Could not load services.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reload]);

  const selected = services.find((service) => service.id === serviceId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || needsRefresh || !selected) return;

    inFlight.current = true;
    setSaving(true);
    setError("");

    try {
      const response = await apiRequest<{
        invoice: {
          id: string;
          appointment_id: string;
          patient_id: string;
        };
      }>("/invoices", {
        method: "POST",
        body: JSON.stringify({
          patient_id: patientId,
          appointment_id: appointmentId,
          items: [{ service_id: selected.id, quantity: 1 }],
        }),
      });

      if (
        !response.invoice?.id ||
        response.invoice.appointment_id !== appointmentId ||
        response.invoice.patient_id !== patientId
      ) {
        throw new Error("The invoice creation response could not be verified.");
      }

      onCreated();
    } catch (err) {
      setNeedsRefresh(true);
      setError(
        `${err instanceof Error ? err.message : "Could not confirm invoice creation."} ` +
        "Refresh the invoice to check its current state before trying again.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  if (loading) return <p role="status">Loading consultation services…</p>;

  if (loadError) {
    return (
      <div>
        <p className="error-message" role="alert">{loadError}</p>
        <button
          type="button"
          className="secondary-button"
          onClick={() => setReload((value) => value + 1)}
        >
          Retry loading services
        </button>
      </div>
    );
  }

  if (services.length === 0) {
    return <p>No active consultation services with a positive price are available.</p>;
  }

  return (
    <form className="booking-form" onSubmit={submit}>
      <h4>Create consultation invoice</h4>

      <div className="field">
        <label htmlFor="invoice-consultation-service">Consultation service</label>
        <select
          id="invoice-consultation-service"
          value={serviceId}
          disabled={saving || needsRefresh}
          onChange={(event) => setServiceId(event.target.value)}
          required
        >
          <option value="">Select a consultation service</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name} — {settlementMoney(service.default_price_minor)}
            </option>
          ))}
        </select>
      </div>

      {selected && (
        <p>
          Quantity: 1
          {" · "}Listed total:{" "}
          <strong>{settlementMoney(selected.default_price_minor)}</strong>
        </p>
      )}

      <p>
        Creating the invoice records the amount due. Payment is collected separately.
      </p>

      {error && <p className="error-message" role="alert">{error}</p>}

      <button
        type="submit"
        className="primary-action"
        disabled={!selected || saving || needsRefresh}
      >
        {saving ? "Creating invoice…" : "Create consultation invoice"}
      </button>
    </form>
  );
}

type InvoicePaymentRequest = {
  request_key: string;
  amount_minor: number;
  method: "CASH" | "BANK_TRANSFER" | "QR";
  reference: string | null;
};

function isSavedInvoicePayment(
  value: unknown,
): value is InvoicePaymentRequest {
  if (!value || typeof value !== "object") return false;

  const request = value as InvoicePaymentRequest;

  return (
    typeof request.request_key === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      request.request_key,
    ) &&
    Number.isSafeInteger(request.amount_minor) &&
    request.amount_minor > 0 &&
    ["CASH", "BANK_TRANSFER", "QR"].includes(request.method) &&
    (request.reference === null ||
      (typeof request.reference === "string" &&
        request.reference.length <= 100))
  );
}

function InvoicePaymentForm({
  actorId,
  invoiceId,
  invoiceStatus,
  outstandingMinor,
  onRecorded,
}: {
  actorId: string;
  invoiceId: string;
  invoiceStatus: string;
  outstandingMinor: number;
  onRecorded: () => void;
}) {
  const storageKey = `pos-invoice-payment:${actorId}:${invoiceId}`;

  const [pending, setPending] = useState<InvoicePaymentRequest | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [method, setMethod] =
    useState<InvoicePaymentRequest["method"]>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);

      if (saved) {
        const request: unknown = JSON.parse(saved);
        if (!isSavedInvoicePayment(request)) {
          throw new Error("Invalid saved payment.");
        }
        setPending(request);
      }
    } catch {
      setStorageError(
        "The saved payment could not be read. Resolve it before recording another payment for this invoice.",
      );
    } finally {
      setReady(true);
    }
  }, [storageKey]);

  async function sendPayment(request: InvoicePaymentRequest) {
    if (inFlight.current) return;

    inFlight.current = true;
    setSaving(true);
    setError("");

    let completed = false;

    try {
      const response = await apiRequest<{
        payment: {
          id: string;
          invoice_id: string;
          amount_minor: number;
          method: string;
          reference: string | null;
          status: string;
        };
        replayed: boolean;
      }>(`/invoices/${invoiceId}/payments`, {
        method: "POST",
        body: JSON.stringify(request),
      });

      if (
        !response.payment?.id ||
        response.payment.invoice_id !== invoiceId ||
        response.payment.amount_minor !== request.amount_minor ||
        response.payment.method !== request.method ||
        response.payment.reference !== request.reference ||
        response.payment.status !== "CONFIRMED" ||
        typeof response.replayed !== "boolean"
      ) {
        throw new Error("The payment response could not be verified.");
      }

      localStorage.removeItem(storageKey);
      setPending(null);
      setConfirmed(true);
      setReference("");
      completed = true;
    } catch (err) {
      setError(
        `${err instanceof Error ? err.message : "Could not confirm payment."} ` +
        "The saved request is retained. Retry it to confirm the result.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }

    if (completed) onRecorded();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      inFlight.current ||
      pending ||
      confirmed ||
      !ready ||
      storageError
    ) {
      return;
    }

    if (
      invoiceStatus !== "OPEN" ||
      !Number.isSafeInteger(outstandingMinor) ||
      outstandingMinor <= 0
    ) {
      setError("Refresh the invoice before recording payment.");
      return;
    }

    if (method !== "CASH" && !reference.trim()) {
      setError("Enter a bank transfer or QR reference.");
      return;
    }

    try {
      const existing = localStorage.getItem(storageKey);

      if (existing) {
        const saved: unknown = JSON.parse(existing);
        if (!isSavedInvoicePayment(saved)) {
          throw new Error("Invalid saved payment.");
        }

        setPending(saved);
        setError("A saved payment exists. Retry it to confirm its result.");
        return;
      }

      const request: InvoicePaymentRequest = {
        request_key: crypto.randomUUID(),
        amount_minor: outstandingMinor,
        method,
        reference: reference.trim() || null,
      };

      localStorage.setItem(storageKey, JSON.stringify(request));
      setPending(request);
      void sendPayment(request);
    } catch {
      setStorageError(
        "The payment request could not be safely saved or read. No new request was sent.",
      );
    }
  }

  if (!ready) return <p role="status">Checking saved payments…</p>;

  if (storageError) {
    return <p className="error-message" role="alert">{storageError}</p>;
  }

  if (pending) {
    return (
      <div className="booking-form">
        <h4>Payment awaiting confirmation</h4>
        <p>
          {settlementMoney(pending.amount_minor)}
          {" · "}{statusLabel(pending.method)}
          {" · "}{pending.reference ?? "No reference"}
        </p>
        <p>
          Retry this saved request to confirm its result. Its original request
          key is reused to prevent a second payment.
        </p>

        {error && <p className="error-message" role="alert">{error}</p>}

        <button
          type="button"
          className="primary-action"
          disabled={saving}
          onClick={() => void sendPayment(pending)}
        >
          {saving ? "Confirming…" : "Retry saved payment"}
        </button>
      </div>
    );
  }

  if (confirmed) {
    return <p className="success-message" role="status">Payment confirmed.</p>;
  }

  if (invoiceStatus !== "OPEN" || outstandingMinor <= 0) return null;

  return (
    <form className="booking-form" onSubmit={submit}>
      <h4>Collect payment</h4>

      <p>
        Amount to collect:{" "}
        <strong>{settlementMoney(outstandingMinor)}</strong>
      </p>

      <div className="field">
        <label htmlFor="invoice-payment-method">Payment method</label>
        <select
          id="invoice-payment-method"
          value={method}
          onChange={(event) =>
            setMethod(event.target.value as InvoicePaymentRequest["method"])
          }
        >
          <option value="BANK_TRANSFER">Bank transfer</option>
          <option value="CASH">Cash</option>
          <option value="QR">QR</option>
        </select>
      </div>

      <div className="field">
        <label htmlFor="invoice-payment-reference">
          Reference {method === "CASH" ? "(optional)" : ""}
        </label>
        <input
          id="invoice-payment-reference"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          maxLength={100}
          required={method !== "CASH"}
        />
      </div>

      {method === "CASH" && <p>An open cash drawer is required.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}

      <button
        type="submit"
        className="primary-action"
        disabled={saving}
      >
        {saving ? "Recording…" : "Record payment received"}
      </button>
    </form>
  );
}

type InvoiceRefundRequest = {
  request_key: string;
  amount_minor: number;
  refund_method: "CASH" | "BANK_TRANSFER" | "QR";
  reason: string;
  provider_allocations: Array<{
    invoice_item_id: string;
    provider_reduction_minor: number;
  }>;
};

type SavedInvoiceRefund = {
  payment_id: string;
  request: InvoiceRefundRequest;
};

function refundAmountMinor(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;

  const [whole, fraction = ""] = text.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

function isSavedInvoiceRefund(value: unknown): value is SavedInvoiceRefund {
  if (!value || typeof value !== "object") return false;

  const saved = value as SavedInvoiceRefund;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (
    typeof saved.payment_id !== "string" ||
    !uuid.test(saved.payment_id) ||
    !saved.request ||
    typeof saved.request !== "object"
  ) {
    return false;
  }

  const request = saved.request;

  if (
    typeof request.request_key !== "string" ||
    !uuid.test(request.request_key) ||
    !Number.isSafeInteger(request.amount_minor) ||
    request.amount_minor <= 0 ||
    !["CASH", "BANK_TRANSFER", "QR"].includes(request.refund_method) ||
    typeof request.reason !== "string" ||
    !request.reason.trim() ||
    request.reason.length > 500 ||
    !Array.isArray(request.provider_allocations) ||
    request.provider_allocations.length > 100
  ) {
    return false;
  }

  const ids = new Set<string>();
  let total = 0;

  for (const allocation of request.provider_allocations) {
    if (
      !allocation ||
      typeof allocation.invoice_item_id !== "string" ||
      !uuid.test(allocation.invoice_item_id) ||
      ids.has(allocation.invoice_item_id) ||
      !Number.isSafeInteger(allocation.provider_reduction_minor) ||
      allocation.provider_reduction_minor < 0
    ) {
      return false;
    }

    ids.add(allocation.invoice_item_id);
    total += allocation.provider_reduction_minor;
    if (!Number.isSafeInteger(total)) return false;
  }

  return total <= request.amount_minor;
}

function InvoiceRefundForm({
  actorId,
  invoiceId,
  invoiceStatus,
  payments,
  providerItems,
  onRecorded,
}: {
  actorId: string;
  invoiceId: string;
  invoiceStatus: string;
  payments: AppointmentInvoiceResponse["payments"];
  providerItems: AppointmentInvoiceResponse["provider_refund_items"];
  onRecorded: () => void;
}) {
  const storageKey = `pos-invoice-refund:${actorId}:${invoiceId}`;

  const [pending, setPending] = useState<SavedInvoiceRefund | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] =
    useState<InvoiceRefundRequest["refund_method"]>("BANK_TRANSFER");
  const [reason, setReason] = useState("");
  const [reductions, setReductions] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);

      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (!isSavedInvoiceRefund(parsed)) {
          throw new Error("Invalid saved refund.");
        }
        setPending(parsed);
      }
    } catch {
      setStorageError(
        "The saved refund could not be read. Resolve it before recording another refund for this invoice.",
      );
    } finally {
      setReady(true);
    }
  }, [storageKey]);

  const refundablePayments = payments.filter(
    (payment) =>
      payment.status === "CONFIRMED" &&
      payment.remaining_refundable_minor > 0,
  );

  const selectedPayment = refundablePayments.find(
    (payment) => payment.id === paymentId,
  );

  async function sendRefund(saved: SavedInvoiceRefund) {
    if (inFlight.current) return;

    inFlight.current = true;
    setSaving(true);
    setError("");
    let completed = false;

    try {
      const response = await apiRequest<{
        refund: {
          id: string;
          invoice_id: string;
          payment_id: string;
          amount_minor: number;
          refund_method: string;
          reason: string;
          provider_allocations: InvoiceRefundRequest["provider_allocations"];
        };
        replayed: boolean;
      }>(
        `/invoices/${invoiceId}/payments/${saved.payment_id}/refunds`,
        {
          method: "POST",
          body: JSON.stringify(saved.request),
        },
      );

      const canonicalAllocations = (
        allocations: InvoiceRefundRequest["provider_allocations"],
      ) => JSON.stringify(
        allocations
          .map((allocation) => ({
            invoice_item_id: allocation.invoice_item_id,
            provider_reduction_minor: allocation.provider_reduction_minor,
          }))
          .sort((a, b) =>
            a.invoice_item_id.localeCompare(b.invoice_item_id),
          ),
      );

      if (
        !response.refund?.id ||
        response.refund.invoice_id !== invoiceId ||
        response.refund.payment_id !== saved.payment_id ||
        response.refund.amount_minor !== saved.request.amount_minor ||
        response.refund.refund_method !== saved.request.refund_method ||
        response.refund.reason !== saved.request.reason ||
        !Array.isArray(response.refund.provider_allocations) ||
        canonicalAllocations(response.refund.provider_allocations) !==
          canonicalAllocations(saved.request.provider_allocations) ||
        typeof response.replayed !== "boolean"
      ) {
        throw new Error("The refund response could not be verified.");
      }

      localStorage.removeItem(storageKey);
      setPending(null);
      setConfirmed(true);
      completed = true;
    } catch (err) {
      setError(
        `${err instanceof Error ? err.message : "Could not confirm refund."} ` +
        "The saved request is retained. Retry it to confirm the result.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }

    if (completed) onRecorded();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      inFlight.current ||
      pending ||
      confirmed ||
      !ready ||
      storageError
    ) {
      return;
    }

    const amountMinor = refundAmountMinor(amount);

    if (
      !selectedPayment ||
      ["CANCELLED", "REFUNDED"].includes(invoiceStatus) ||
      amountMinor === null ||
      amountMinor <= 0 ||
      amountMinor > selectedPayment.remaining_refundable_minor
    ) {
      setError("Select a payment and enter a positive refund within its refundable balance.");
      return;
    }

    if (!reason.trim()) {
      setError("Enter the reason for this refund.");
      return;
    }

    if (providerItems.length > 100) {
      setError("This invoice has too many provider items for this refund form.");
      return;
    }

    const allocations: InvoiceRefundRequest["provider_allocations"] = [];
    let totalReduction = 0;

    for (const item of providerItems) {
      const reduction = refundAmountMinor(
        reductions[item.invoice_item_id] ?? "",
      );

      if (
        reduction === null ||
        reduction > item.remaining_provider_entitlement_minor
      ) {
        setError(
          "Enter an explicit reduction for every provider item, including 0 when the centre absorbs it. Each reduction must stay within its remaining entitlement.",
        );
        return;
      }

      if (reduction > 0 && item.positive_reduction_supported !== 1) {
        setError("A positive reduction is not supported for one of these settlements.");
        return;
      }

      totalReduction += reduction;
      allocations.push({
        invoice_item_id: item.invoice_item_id,
        provider_reduction_minor: reduction,
      });
    }

    if (
      !Number.isSafeInteger(totalReduction) ||
      totalReduction > amountMinor
    ) {
      setError("Total provider reductions cannot exceed the refund amount.");
      return;
    }

    try {
      const existing = localStorage.getItem(storageKey);

      if (existing) {
        const saved: unknown = JSON.parse(existing);
        if (!isSavedInvoiceRefund(saved)) {
          throw new Error("Invalid saved refund.");
        }

        setPending(saved);
        setError("A saved refund exists. Retry it to confirm its result.");
        return;
      }

      const saved: SavedInvoiceRefund = {
        payment_id: selectedPayment.id,
        request: {
          request_key: crypto.randomUUID(),
          amount_minor: amountMinor,
          refund_method: method,
          reason: reason.trim(),
          provider_allocations: allocations.sort((a, b) =>
            a.invoice_item_id.localeCompare(b.invoice_item_id),
          ),
        },
      };

      localStorage.setItem(storageKey, JSON.stringify(saved));
      setPending(saved);
      void sendRefund(saved);
    } catch {
      setStorageError(
        "The refund request could not be safely saved or read. No new request was sent.",
      );
    }
  }

  if (!ready) return <p role="status">Checking saved refunds…</p>;

  if (storageError) {
    return <p className="error-message" role="alert">{storageError}</p>;
  }

  if (pending) {
    return (
      <div className="booking-form">
        <h4>Refund awaiting confirmation</h4>
        <p>
          {settlementMoney(pending.request.amount_minor)}
          {" · "}{statusLabel(pending.request.refund_method)}
        </p>
        <p>{pending.request.reason}</p>
        <ul>
          {pending.request.provider_allocations.map((allocation) => (
            <li key={allocation.invoice_item_id}>
              Provider reduction{" "}
              {settlementMoney(allocation.provider_reduction_minor)}
              <small className="settlement-record-id">
                Item {allocation.invoice_item_id}
              </small>
            </li>
          ))}
        </ul>
        <p>
          Retry this saved request to confirm its result. Its original request
          key is reused to prevent a second refund.
        </p>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button
          type="button"
          className="primary-action"
          disabled={saving}
          onClick={() => void sendRefund(pending)}
        >
          {saving ? "Confirming…" : "Retry saved refund"}
        </button>
      </div>
    );
  }

  if (confirmed) {
    return <p className="success-message" role="status">Refund confirmed.</p>;
  }

  if (
    ["CANCELLED", "REFUNDED"].includes(invoiceStatus) ||
    refundablePayments.length === 0
  ) {
    return null;
  }

  return (
    <form className="booking-form" onSubmit={submit}>
      <h4>Record patient refund</h4>

      <div className="field">
        <label htmlFor="refund-original-payment">Original payment</label>
        <select
          id="refund-original-payment"
          value={paymentId}
          onChange={(event) => {
            setPaymentId(event.target.value);
            setAmount("");
            setError("");
          }}
          required
        >
          <option value="">Select a payment</option>
          {refundablePayments.map((payment) => (
            <option key={payment.id} value={payment.id}>
              {statusLabel(payment.method)}
              {" · "}{payment.reference ?? payment.id}
              {" · refundable "}
              {settlementMoney(payment.remaining_refundable_minor)}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-grid">
        <div className="field">
          <label htmlFor="patient-refund-amount">Refund amount (LKR)</label>
          <input
            id="patient-refund-amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="patient-refund-method">Refund method</label>
          <select
            id="patient-refund-method"
            value={method}
            onChange={(event) =>
              setMethod(
                event.target.value as InvoiceRefundRequest["refund_method"],
              )
            }
          >
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="CASH">Cash</option>
            <option value="QR">QR</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="patient-refund-reason">Reason</label>
        <textarea
          id="patient-refund-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          required
        />
      </div>

      <h4>Provider entitlement reductions</h4>
      <p>
        Enter the amount by which each provider's entitlement should decrease.
        Enter 0 explicitly when the centre absorbs that part of the refund.
      </p>

      {providerItems.map((item) => (
        <div className="field" key={item.invoice_item_id}>
          <label htmlFor={`refund-provider-${item.invoice_item_id}`}>
            {item.description}
            {" · "}{item.doctor_name ?? item.lab_provider_name ?? "Provider"}
          </label>
          <p>
            Remaining entitlement:{" "}
            {settlementMoney(item.remaining_provider_entitlement_minor)}
          </p>
          {item.settlement_id && (
            <p>
              {item.settlement_status === "PAID"
                ? "This item has a paid settlement. A positive reduction creates a recovery adjustment."
                : "This item is linked to an existing settlement."}
            </p>
          )}
          {item.positive_reduction_supported !== 1 && (
            <p>Only a zero reduction is currently supported for this item.</p>
          )}
          <input
            id={`refund-provider-${item.invoice_item_id}`}
            inputMode="decimal"
            placeholder="Enter 0 or the reduction amount"
            value={reductions[item.invoice_item_id] ?? ""}
            onChange={(event) =>
              setReductions((current) => ({
                ...current,
                [item.invoice_item_id]: event.target.value,
              }))
            }
            required
          />
        </div>
      ))}

      {method === "CASH" && <p>An open cash drawer is required.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}

      <button type="submit" className="primary-action" disabled={saving}>
        {saving ? "Recording…" : "Record refund issued"}
      </button>
    </form>
  );
}