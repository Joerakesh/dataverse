import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { connectDB } from "@/src/lib/mongodb";
import Participant from "@/models/Participant";
import RegistrationFlow from "@/models/RegistrationFlow";
import Settings from "@/models/Settings";

const FLOW_COOKIE = "dv_registration_flow";
const FLOW_DURATION_MS = 12 * 60 * 60 * 1000;

export function normalizeKey(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

export function normalizeIndianMobile(value: string) {
  const digits = value.replace(/\D/g, "");
  const mobile = digits.length === 10
    ? digits
    : digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : "";
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    throw new Error("Enter a valid 10-digit Indian mobile number.");
  }
  return mobile;
}

export function normalizeRegisterNumber(value: string) {
  const registerNumber = value.trim().replace(/\s+/g, " ").toUpperCase();
  if (registerNumber.length > 60 || !/^[A-Z0-9][A-Z0-9./ -]*$/.test(registerNumber)) {
    throw new Error("Enter a valid college register number.");
  }
  return registerNumber;
}

export function normalizeRegistrationEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }
  return email;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createPersonId() {
  return "DV26-" + randomBytes(4).toString("hex").toUpperCase();
}

export function createRegistrationReference() {
  return "DVR26-" + randomBytes(5).toString("hex").toUpperCase();
}

export async function createOrFindParticipant(input: {
  name: string;
  mobile: string;
  email: string;
  college: string;
  city: string;
  department: string;
  registerNumber: string;
  allowInstitutionMismatch?: boolean;
}) {
  await connectDB();
  const mobile = normalizeIndianMobile(input.mobile);
  const email = normalizeRegistrationEmail(input.email);
  const collegeKey = normalizeKey(input.college);
  const departmentKey = normalizeKey(input.department);
  const registerNumber = normalizeRegisterNumber(input.registerNumber);

  // Email is the participant's unique login identity. Mobile numbers are
  // contact details and may legitimately be shared by family/team members.
  let existing = await Participant.findOne({ email });
  if (!existing) {
    existing = await Participant.findOne({ collegeKey, registerNumber });
    if (existing && existing.email && existing.email !== email) {
      return { error: "This college register number is already linked to another participant. Please contact the organisers if your email needs correction." } as const;
    }
  }

  if (existing) {
    if (existing.registerNumber && existing.registerNumber !== registerNumber) {
      return { error: "This email address is already linked to a different college register number. Please contact the organisers if it needs correction." } as const;
    }
    if (!input.allowInstitutionMismatch &&
        (existing.collegeKey !== collegeKey || existing.departmentKey !== departmentKey)) {
      return { error: "This email address is already registered with a different college or department. Please contact the organisers if those details need correction." } as const;
    }

    const registerNumberOwner = await Participant.findOne({
      collegeKey: existing.collegeKey,
      registerNumber,
    }).select("_id").lean();
    if (registerNumberOwner && registerNumberOwner._id.toString() !== existing._id.toString()) {
      return { error: "This college register number is already linked to another participant." } as const;
    }

    let changed = false;
    if (!existing.email) {
      existing.email = email;
      changed = true;
    }
    if (existing.mobile !== mobile) {
      existing.mobile = mobile;
      changed = true;
    }
    if (!existing.registerNumber) {
      existing.registerNumber = registerNumber;
      changed = true;
    }
    if (changed) await existing.save();
    return { participant: existing } as const;
  }

  const rollNumberOwner = await Participant.findOne({ collegeKey, registerNumber }).select("_id").lean();
  if (rollNumberOwner) {
    return { error: "This college register number is already linked to another participant." } as const;
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const participant = await Participant.create({
        personId: createPersonId(),
        name: input.name.trim(),
        mobile,
        email,
        college: input.college.trim(),
        collegeKey,
        city: input.city.trim(),
        department: input.department.trim(),
        departmentKey,
        registerNumber,
        eventSlugs: [],
      });
      return { participant } as const;
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === 11000) {
        const emailDuplicate = await Participant.findOne({ email });
        if (emailDuplicate) {
          if (emailDuplicate.registerNumber && emailDuplicate.registerNumber !== registerNumber) {
            return { error: "This email address is already linked to a different college register number." } as const;
          }
          if (!emailDuplicate.registerNumber) {
            emailDuplicate.registerNumber = registerNumber;
            await emailDuplicate.save();
          }
          return { participant: emailDuplicate } as const;
        }
        const rollDuplicate = await Participant.findOne({ collegeKey, registerNumber }).select("_id").lean();
        if (rollDuplicate) {
          return { error: "This college register number is already linked to another participant." } as const;
        }
        continue;
      }
      throw error;
    }
  }

  return { error: "Unable to create the participant record. Please try again." } as const;
}

export async function createRegistrationFlow(participantId: string) {
  await connectDB();
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + FLOW_DURATION_MS);
  await RegistrationFlow.create({ tokenHash: hashToken(token), participantId, expiresAt });

  const cookieStore = await cookies();
  cookieStore.set(FLOW_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: expiresAt,
  });
}

export async function getFlowParticipant() {
  await connectDB();
  const cookieStore = await cookies();
  const token = cookieStore.get(FLOW_COOKIE)?.value;
  if (!token) return null;

  const flow = await RegistrationFlow.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!flow) return null;
  return Participant.findById(flow.participantId);
}

export async function getPublicRegistrationStatus() {
  await connectDB();
  const settings = await Settings.findOne({ symposiumName: "DATAVERSE" }).sort({ createdAt: 1 }).lean();
  const now = Date.now();
  const deadline = settings?.registrationDeadline ? new Date(settings.registrationDeadline).getTime() : null;
  const registrationOpen = settings
    ? settings.registrationEnabled !== false && settings.maintenanceMode !== true && (!deadline || deadline > now)
    : false;

  const releaseValue = process.env.DATAVERSE_ID_LOOKUP_ENABLED_AT;
  const releaseDate = releaseValue ? new Date(releaseValue) : null;
  const idLookupEnabled = Boolean(releaseDate && !Number.isNaN(releaseDate.getTime()) && now >= releaseDate.getTime());

  return {
    registrationOpen,
    registrationDeadline: deadline ? new Date(deadline).toISOString() : null,
    idLookupEnabled,
    idLookupEnabledAt: releaseDate && !Number.isNaN(releaseDate.getTime()) ? releaseDate.toISOString() : null,
  };
}
