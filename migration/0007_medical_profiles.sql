-- 顧客（医療法人・クリニック）と所属医師のプロフィール、画像添付
BEGIN;

CREATE TABLE IF NOT EXISTS doctors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES customers(id),
    display_name text NOT NULL,
    display_name_kana text,
    department text,
    email text,
    tel text,
    birth_date date,
    gender text,
    address text,
    profile text,
    affiliations text,
    qualifications text,
    specialty text,
    treatment_style text,
    message text,
    employee_identifier text,
    employee_number text,
    status text NOT NULL DEFAULT '稼働中',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    updated_by uuid,
    CONSTRAINT doctors_gender_check CHECK (gender IS NULL OR gender IN ('male', 'female', 'other', 'undisclosed'))
);

CREATE INDEX IF NOT EXISTS doctors_customer_id_idx ON doctors (customer_id);

CREATE TABLE IF NOT EXISTS customer_profile_images (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    title text NOT NULL,
    file_name text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid
);

CREATE INDEX IF NOT EXISTS customer_profile_images_customer_id_idx
    ON customer_profile_images (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS doctor_profile_images (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id uuid NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    image_type text NOT NULL DEFAULT 'profile',
    title text NOT NULL,
    file_name text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid,
    CONSTRAINT doctor_profile_images_type_check CHECK (image_type IN ('profile', 'credential', 'document'))
);

CREATE INDEX IF NOT EXISTS doctor_profile_images_doctor_id_idx
    ON doctor_profile_images (doctor_id, created_at DESC);

DROP TRIGGER IF EXISTS doctors_set_updated_at ON doctors;
CREATE TRIGGER doctors_set_updated_at
    BEFORE UPDATE ON doctors FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS doctors_audit_row_change ON doctors;
CREATE TRIGGER doctors_audit_row_change
    AFTER INSERT OR UPDATE OR DELETE ON doctors FOR EACH ROW EXECUTE FUNCTION audit_row_change();

ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_profile_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_profile_images ENABLE ROW LEVEL SECURITY;

COMMIT;
