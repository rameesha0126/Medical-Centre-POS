
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../db/database.js";
import { requireAuth } from "../auth/auth.routes.js";

const router = Router();

const createInvoiceSchema = z.object({
  patient_id: z.string().uuid(),
  appointment_id: z.string().uuid().optional(),
  items: z.array(
    z.object({
      service_id: z.string().uuid(),
      quantity: z.number().int().min(1).max(100),
    }),
  ).min(1).max(30),
});

type User = {
  id: string;
  role: "OWNER" | "STAFF";
};

type AppointmentRow = {
  id: string;
  patient_id: string;
  doctor_id: string;
  status: string;
};

type ServiceRow = {
  id: string;
  name: string;
  service_type: "CONSULTATION" | "LAB" | "PROCEDURE";
  default_price_minor: number;
  lab_provider_id: string | null;
  default_provider_share_basis_points: number | null;
};

type InvoiceItemInput = {
  service_id: string;
  quantity: number;
};

type CalculatedInvoiceItem = {
  id: string;
  service_id: string;
  doctor_id: string | null;
  lab_provider_id: string | null;
  description: string;
  quantity: number;
  unit_price_minor: number;
  line_total_minor: number;
  provider_share_minor: number;
  center_share_minor: number;
};

function localDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}${month}${day}`;
}

function getInvoiceDetails(invoiceId: string) {
  const invoice = db.prepare(`
    SELECT
      i.id,
      i.invoice_number,
      i.patient_id,
      p.full_name AS patient_name,
      p.phone AS patient_phone,
      i.appointment_id,
      i.status,
      i.subtotal_minor,
      i.discount_minor,
      i.total_minor,
      i.created_by,
      i.created_at
    FROM invoices i
    INNER JOIN patients p ON p.id = i.patient_id
    WHERE i.id = ?
  `).get(invoiceId);

  if (!invoice) return null;

  const items = db.prepare(`
    SELECT
      ii.id,
      ii.service_id,
      ii.doctor_id,
      d.full_name AS doctor_name,
      ii.lab_provider_id,
      lp.name AS lab_provider_name,
      ii.description,
      ii.quantity,
      ii.unit_price_minor,
      ii.line_total_minor,
      ii.provider_share_minor,
      ii.center_share_minor
    FROM invoice_items ii
    LEFT JOIN doctors d ON d.id = ii.doctor_id
    LEFT JOIN lab_providers lp ON lp.id = ii.lab_provider_id
    WHERE ii.invoice_id = ?
    ORDER BY ii.rowid
  `).all(invoiceId);

  return { ...invoice, items };
}

// POST /api/invoices
// Owner and staff can create invoices.
router.post("/", requireAuth, (req, res) => {
  const parsed = createInvoiceSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid invoice details.",
      details: parsed.error.flatten(),
    });
    return;
  }

  const data = parsed.data;
  const user = res.locals.user as User;

  const patient = db.prepare(`
    SELECT id FROM patients WHERE id = ?
  `).get(data.patient_id);

  if (!patient) {
    res.status(404).json({ error: "Patient not found." });
    return;
  }

  // Combine duplicate service entries so each service appears once.
  const quantities = new Map<string, number>();

  for (const item of data.items) {
    const totalQuantity =
      (quantities.get(item.service_id) ?? 0) + item.quantity;

    if (totalQuantity > 100) {
      res.status(400).json({
        error: "The total quantity of a service cannot exceed 100.",
      });
      return;
    }

    quantities.set(item.service_id, totalQuantity);
  }

  const appointment = data.appointment_id
    ? db.prepare(`
        SELECT id, patient_id, doctor_id, status
        FROM appointments
        WHERE id = ?
      `).get(data.appointment_id) as AppointmentRow | undefined
    : undefined;

  if (data.appointment_id && !appointment) {
    res.status(404).json({ error: "Appointment not found." });
    return;
  }

  if (appointment) {
    if (appointment.patient_id !== data.patient_id) {
      res.status(400).json({
        error: "The appointment does not belong to this patient.",
      });
      return;
    }

    if (["CANCELLED", "NO_SHOW", "COMPLETED"].includes(appointment.status)) {
      res.status(409).json({
        error: "An invoice cannot be created for this appointment status.",
      });
      return;
    }

    const existingInvoice = db.prepare(`
      SELECT id
      FROM invoices
      WHERE appointment_id = ?
        AND status != 'CANCELLED'
      LIMIT 1
    `).get(data.appointment_id);

    if (existingInvoice) {
      res.status(409).json({
        error: "An invoice already exists for this appointment.",
      });
      return;
    }
  }

  const serviceIds = [...quantities.keys()];
  const services = new Map<string, ServiceRow>();

  for (const serviceId of serviceIds) {
    const service = db.prepare(`
      SELECT
        s.id,
        s.name,
        s.service_type,
        s.default_price_minor,
        s.lab_provider_id,
        lp.default_provider_share_basis_points
      FROM services s
      LEFT JOIN lab_providers lp ON lp.id = s.lab_provider_id
      WHERE s.id = ? AND s.is_active = 1
    `).get(serviceId) as ServiceRow | undefined;

    if (!service) {
      res.status(404).json({
        error: "One or more services were not found or are inactive.",
        service_id: serviceId,
      });
      return;
    }

    services.set(serviceId, service);
  }

  const serviceTypes = [...services.values()].map(
    (service) => service.service_type,
  );

  // Consultation invoices must be linked to an appointment.
  if (!appointment && serviceTypes.includes("CONSULTATION")) {
    res.status(400).json({
      error: "A consultation invoice must be linked to an appointment.",
    });
    return;
  }

  // Keep consultation invoices separate from lab and procedure invoices.
  if (appointment) {
  const consultationServiceId =
    serviceIds.length === 1 ? serviceIds[0] : undefined;

  if (
    serviceTypes.length !== 1 ||
    serviceTypes[0] !== "CONSULTATION" ||
    !consultationServiceId ||
    quantities.get(consultationServiceId) !== 1
  ) {
    res.status(400).json({
      error: "An appointment invoice must contain exactly one consultation service with quantity 1.",
    });
    return;
  }
}

  if (!appointment && serviceTypes.includes("CONSULTATION")) {
    res.status(400).json({
      error: "Consultation services require an appointment.",
    });
    return;
  }

  if (appointment && serviceTypes.some((type) => type !== "CONSULTATION")) {
    res.status(400).json({
      error: "Laboratory tests and procedures must be invoiced separately from consultations.",
    });
    return;
  }

  const calculatedItems: CalculatedInvoiceItem[] = [];

  for (const [serviceId, quantity] of quantities.entries()) {
    const service = services.get(serviceId)!;

    const unitPrice = service.default_price_minor;
    const lineTotal = unitPrice * quantity;

    let doctorId: string | null = null;
    let labProviderId: string | null = null;
    let providerShare = 0;

    if (service.service_type === "CONSULTATION") {
      if (!appointment) {
        res.status(400).json({
          error: "Consultation service requires an appointment.",
        });
        return;
      }

      const doctor = db.prepare(`
        SELECT consultation_fee_minor
        FROM doctors
        WHERE id = ?
      `).get(appointment.doctor_id) as {
        consultation_fee_minor: number;
      } | undefined;

      if (!doctor) {
        res.status(404).json({ error: "Appointment doctor not found." });
        return;
      }

      doctorId = appointment.doctor_id;
      providerShare = doctor.consultation_fee_minor * quantity;

      if (providerShare > lineTotal) {
        res.status(400).json({
          error: `The consultation price for "${service.name}" is lower than the doctor's fixed fee.`,
        });
        return;
      }
    } else if (service.service_type === "LAB") {
      if (
        !service.lab_provider_id ||
        service.default_provider_share_basis_points === null
      ) {
        res.status(400).json({
          error: `Laboratory service "${service.name}" has no valid provider configuration.`,
        });
        return;
      }

      labProviderId = service.lab_provider_id;

      // Round to the nearest minor currency unit.
      providerShare = Math.round(
        (lineTotal * service.default_provider_share_basis_points) / 10000,
      );
    }

    const centerShare = lineTotal - providerShare;

    calculatedItems.push({
      id: randomUUID(),
      service_id: service.id,
      doctor_id: doctorId,
      lab_provider_id: labProviderId,
      description: service.name,
      quantity,
      unit_price_minor: unitPrice,
      line_total_minor: lineTotal,
      provider_share_minor: providerShare,
      center_share_minor: centerShare,
    });
  }

  const subtotal = calculatedItems.reduce(
    (sum, item) => sum + item.line_total_minor,
    0,
  );

  if (!Number.isSafeInteger(subtotal) || subtotal <= 0) {
    res.status(400).json({
      error: "The invoice total must be greater than zero.",
    });
    return;
  }

  const invoiceId = randomUUID();
  const invoiceDate = localDateString();
  const invoicePrefix = `INV-${invoiceDate}-`;

  try {
    const createInvoice = db.transaction(() => {
      // Generate a sequential invoice number safely inside the transaction.
      const previous = db.prepare(`
        SELECT invoice_number
        FROM invoices
        WHERE invoice_number LIKE ?
        ORDER BY invoice_number DESC
        LIMIT 1
      `).get(`${invoicePrefix}%`) as {
        invoice_number: string;
      } | undefined;

      const previousNumber = previous
        ? Number(previous.invoice_number.slice(invoicePrefix.length))
        : 0;

      if (data.appointment_id) {
        const currentAppointment = db.prepare(`
          SELECT patient_id, status
          FROM appointments
          WHERE id = ?
        `).get(data.appointment_id) as {
          patient_id: string;
          status: string;
        } | undefined;

        if (
          !currentAppointment ||
          currentAppointment.patient_id !== data.patient_id ||
          ["CANCELLED", "NO_SHOW", "COMPLETED"].includes(currentAppointment.status)
        ) {
          return {
            ok: false as const,
            error: "The appointment can no longer be invoiced. Refresh the queue.",
          };
        }

        const existing = db.prepare(`
          SELECT id FROM invoices
          WHERE appointment_id = ? AND status != 'CANCELLED'
          LIMIT 1
        `).get(data.appointment_id);

        if (existing) {
          return {
            ok: false as const,
            error: "An invoice already exists for this appointment. Refresh the invoice.",
          };
        }
      }

      const invoiceNumber =
        `${invoicePrefix}${String(previousNumber + 1).padStart(4, "0")}`;

      db.prepare(`
        INSERT INTO invoices (
          id,
          invoice_number,
          patient_id,
          appointment_id,
          status,
          subtotal_minor,
          discount_minor,
          total_minor,
          created_by
        )
        VALUES (?, ?, ?, ?, 'OPEN', ?, 0, ?, ?)
      `).run(
        invoiceId,
        invoiceNumber,
        data.patient_id,
        data.appointment_id ?? null,
        subtotal,
        subtotal,
        user.id,
      );

      const insertItem = db.prepare(`
        INSERT INTO invoice_items (
          id,
          invoice_id,
          service_id,
          doctor_id,
          description,
          quantity,
          unit_price_minor,
          line_total_minor,
          provider_share_minor,
          center_share_minor,
          lab_provider_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of calculatedItems) {
        insertItem.run(
          item.id,
          invoiceId,
          item.service_id,
          item.doctor_id,
          item.description,
          item.quantity,
          item.unit_price_minor,
          item.line_total_minor,
          item.provider_share_minor,
          item.center_share_minor,
          item.lab_provider_id,
        );
      }

      db.prepare(`
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details_json
        )
        VALUES (?, 'CREATE', 'INVOICE', ?, ?)
      `).run(
        user.id,
        invoiceId,
        JSON.stringify({
          invoice_number: invoiceNumber,
          patient_id: data.patient_id,
          appointment_id: data.appointment_id ?? null,
          total_minor: subtotal,
          item_count: calculatedItems.length,
        }),
      );

      return { ok: true as const };
    });

    const creation = createInvoice.immediate();

    if (!creation.ok) {
      res.status(409).json({ error: creation.error });
      return;
    }

    const invoice = getInvoiceDetails(invoiceId);

    res.status(201).json({
      message: "Invoice created successfully.",
      invoice,
    });
  } catch (error) {
    console.error("Invoice creation failed:", error);
    res.status(500).json({
      error: "Could not create invoice.",
    });
  }
});

// GET /api/invoices/by-appointment/:appointmentId
router.get("/by-appointment/:appointmentId", requireAuth, (req, res) => {
  const parsed = z.string().uuid().safeParse(req.params.appointmentId);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid appointment ID." });
    return;
  }

  try {
    const result = db.transaction(() => {
      const appointment = db.prepare(`
        SELECT id FROM appointments WHERE id = ?
      `).get(parsed.data);

      if (!appointment) return { found: false as const };

      const header = db.prepare(`
        SELECT id, total_minor
        FROM invoices
        WHERE appointment_id = ? AND status != 'CANCELLED'
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `).get(parsed.data) as {
        id: string;
        total_minor: number;
      } | undefined;

      if (!header) {
        return {
          found: true as const,
          invoice: null,
          payments: [],
          refunds: [],
          provider_refund_items: [],
          balance: null,
        };
      }

      const payments = db.prepare(`
        SELECT
          p.id,
          p.amount_minor,
          p.method,
          p.reference,
          p.status,
          p.paid_at,
          p.cash_session_id,
          COALESCE((
            SELECT SUM(r.amount_minor)
            FROM refunds r
            WHERE r.payment_id = p.id
          ), 0) AS refunded_minor,
          CASE
            WHEN p.status = 'CONFIRMED' THEN MAX(
              0,
              p.amount_minor - COALESCE((
                SELECT SUM(r.amount_minor)
                FROM refunds r
                WHERE r.payment_id = p.id
              ), 0)
            )
            ELSE 0
          END AS remaining_refundable_minor
        FROM payments p
        WHERE p.invoice_id = ?
        ORDER BY p.paid_at, p.id
      `).all(header.id);

      const providerRefundItems = db.prepare(`
        SELECT
          ii.id AS invoice_item_id,
          ii.description,
          ii.doctor_id,
          d.full_name AS doctor_name,
          ii.lab_provider_id,
          lp.name AS lab_provider_name,
          ii.provider_share_minor,
          COALESCE((
            SELECT SUM(rpa.provider_reduction_minor)
            FROM refund_provider_allocations rpa
            JOIN refunds r ON r.id = rpa.refund_id
            JOIN payments p ON p.id = r.payment_id
            WHERE rpa.invoice_item_id = ii.id
              AND p.status = 'CONFIRMED'
          ), 0) AS previously_reduced_minor,
          MAX(
            0,
            ii.provider_share_minor - COALESCE((
              SELECT SUM(rpa.provider_reduction_minor)
              FROM refund_provider_allocations rpa
              JOIN refunds r ON r.id = rpa.refund_id
              JOIN payments p ON p.id = r.payment_id
              WHERE rpa.invoice_item_id = ii.id
                AND p.status = 'CONFIRMED'
            ), 0)
          ) AS remaining_provider_entitlement_minor,
          ps.id AS settlement_id,
          ps.provider_type AS settlement_provider_type,
          ps.status AS settlement_status,
          CASE
            WHEN ps.id IS NULL
              OR (ps.provider_type = 'DOCTOR' AND ps.status = 'PAID')
            THEN 1
            ELSE 0
          END AS positive_reduction_supported
        FROM invoice_items ii
        LEFT JOIN doctors d ON d.id = ii.doctor_id
        LEFT JOIN lab_providers lp ON lp.id = ii.lab_provider_id
        LEFT JOIN provider_settlement_items psi
          ON psi.invoice_item_id = ii.id
        LEFT JOIN provider_settlements ps ON ps.id = psi.settlement_id
        WHERE ii.invoice_id = ?
          AND ii.provider_share_minor > 0
        ORDER BY ii.rowid
      `).all(header.id);

      const refunds = db.prepare(`
        SELECT
          r.id, r.payment_id, r.amount_minor,
          r.reason, r.refund_method, r.cash_session_id
        FROM refunds r
        JOIN payments p ON p.id = r.payment_id
        WHERE p.invoice_id = ?
        ORDER BY r.rowid
      `).all(header.id);

      const totals = db.prepare(`
        SELECT
          COALESCE((
            SELECT SUM(amount_minor) FROM payments
            WHERE invoice_id = ? AND status = 'CONFIRMED'
          ), 0) AS received_minor,
          COALESCE((
            SELECT SUM(r.amount_minor)
            FROM refunds r
            JOIN payments p ON p.id = r.payment_id
            WHERE p.invoice_id = ? AND p.status = 'CONFIRMED'
          ), 0) AS refunded_minor
      `).get(header.id, header.id) as {
        received_minor: number;
        refunded_minor: number;
      };

      const netPaid = totals.received_minor - totals.refunded_minor;

      return {
        found: true as const,
        invoice: getInvoiceDetails(header.id),
        payments,
        refunds,
        provider_refund_items: providerRefundItems,
        balance: {
          received_minor: totals.received_minor,
          refunded_minor: totals.refunded_minor,
          net_paid_minor: netPaid,
          outstanding_minor: Math.max(0, header.total_minor - netPaid),
        },
      };
    })();

    if (!result.found) {
      res.status(404).json({ error: "Appointment not found." });
      return;
    }

    const { found, ...response } = result;
    res.json(response);
  } catch (error) {
    console.error("Appointment invoice lookup failed:", error);
    res.status(500).json({ error: "Could not load the appointment invoice." });
  }
});

// GET /api/invoices/:id
// Retrieve an invoice and its stored line-item calculations.
router.get("/:id", requireAuth, (req, res) => {
  const invoiceId = req.params.id;

  if (
    typeof invoiceId !== "string" ||
    !z.string().uuid().safeParse(invoiceId).success
  ) {
    res.status(400).json({ error: "Invalid invoice ID." });
    return;
  }

  const invoice = getInvoiceDetails(invoiceId);

  if (!invoice) {
    res.status(404).json({ error: "Invoice not found." });
    return;
  }

  res.json({ invoice });
});

export default router;
