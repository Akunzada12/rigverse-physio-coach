-- ANIMATED database schema (PostgreSQL).
-- GENERATED from backend/app/models.py. Do not edit by hand; regenerate with:
--   cd backend && PYTHONPATH=..:. python ../database/generate_schema.py > ../database/schema.sql
-- The app also creates these tables itself on first start (SQLAlchemy create_all), so loading
-- this file is optional: use it to review the design, or to create the tables ahead of time.

CREATE TABLE users (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	role VARCHAR(20) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE TABLE consents (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	consent_type VARCHAR(40) NOT NULL, 
	granted BOOLEAN NOT NULL, 
	policy_version VARCHAR(16) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_consents_user_id ON consents (user_id);

CREATE TABLE physiotherapists (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	qualifications VARCHAR(255) NOT NULL, 
	therapist_code VARCHAR(16) NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX ix_physiotherapists_therapist_code ON physiotherapists (therapist_code);

CREATE TABLE user_preferences (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	language VARCHAR(8) NOT NULL, 
	accessibility_settings JSON NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);


CREATE TABLE exercises (
	id SERIAL NOT NULL, 
	key VARCHAR(64) NOT NULL, 
	name VARCHAR(160) NOT NULL, 
	name_ur VARCHAR(160) NOT NULL, 
	category VARCHAR(32) NOT NULL, 
	posture VARCHAR(16) NOT NULL, 
	instructions JSON NOT NULL, 
	config JSON NOT NULL, 
	is_template BOOLEAN NOT NULL, 
	created_by INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(created_by) REFERENCES physiotherapists (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX ix_exercises_key ON exercises (key);

CREATE TABLE patients (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	therapist_id INTEGER, 
	profile_details JSON NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(therapist_id) REFERENCES physiotherapists (id) ON DELETE SET NULL
);


CREATE TABLE exercise_plans (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	therapist_id INTEGER NOT NULL, 
	name VARCHAR(160) NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	notes TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(therapist_id) REFERENCES physiotherapists (id) ON DELETE CASCADE
);

CREATE INDEX ix_exercise_plans_patient_id ON exercise_plans (patient_id);

CREATE TABLE exercise_references (
	id SERIAL NOT NULL, 
	exercise_id INTEGER NOT NULL, 
	recorded_by INTEGER, 
	version INTEGER NOT NULL, 
	source VARCHAR(16) NOT NULL, 
	approval_status VARCHAR(16) NOT NULL, 
	approved_by INTEGER, 
	approved_at TIMESTAMP WITH TIME ZONE, 
	notes TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(exercise_id) REFERENCES exercises (id) ON DELETE CASCADE, 
	FOREIGN KEY(recorded_by) REFERENCES physiotherapists (id) ON DELETE SET NULL, 
	FOREIGN KEY(approved_by) REFERENCES physiotherapists (id) ON DELETE SET NULL
);

CREATE INDEX ix_exercise_references_exercise_id ON exercise_references (exercise_id);

CREATE TABLE progress_reports (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	report_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	report_data JSON NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE
);

CREATE INDEX ix_progress_reports_patient_id ON progress_reports (patient_id);

CREATE TABLE plan_exercises (
	id SERIAL NOT NULL, 
	plan_id INTEGER NOT NULL, 
	exercise_id INTEGER NOT NULL, 
	reference_id INTEGER NOT NULL, 
	position INTEGER NOT NULL, 
	permitted_limits JSON NOT NULL, 
	target_repetitions INTEGER NOT NULL, 
	side VARCHAR(8) NOT NULL, 
	tolerance FLOAT, 
	asymmetry_tol FLOAT, 
	rest_seconds INTEGER NOT NULL, 
	note TEXT NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(plan_id) REFERENCES exercise_plans (id) ON DELETE CASCADE, 
	FOREIGN KEY(exercise_id) REFERENCES exercises (id), 
	FOREIGN KEY(reference_id) REFERENCES exercise_references (id)
);

CREATE INDEX ix_plan_exercises_plan_id ON plan_exercises (plan_id);

CREATE TABLE reference_measurements (
	id SERIAL NOT NULL, 
	reference_id INTEGER NOT NULL, 
	joint_angles JSON NOT NULL, 
	sequence_data JSON NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (reference_id), 
	FOREIGN KEY(reference_id) REFERENCES exercise_references (id) ON DELETE CASCADE
);


CREATE TABLE sessions (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	plan_id INTEGER, 
	start_time TIMESTAMP WITH TIME ZONE NOT NULL, 
	end_time TIMESTAMP WITH TIME ZONE, 
	status VARCHAR(16) NOT NULL, 
	camera_source VARCHAR(32) NOT NULL, 
	duration_seconds INTEGER NOT NULL, 
	character VARCHAR(16), 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(plan_id) REFERENCES exercise_plans (id) ON DELETE SET NULL
);

CREATE INDEX ix_sessions_patient_id ON sessions (patient_id);

CREATE TABLE movement_results (
	id SERIAL NOT NULL, 
	session_id INTEGER NOT NULL, 
	exercise_id INTEGER NOT NULL, 
	rep_index INTEGER NOT NULL, 
	evaluation VARCHAR(24) NOT NULL, 
	reasons JSON NOT NULL, 
	confidence FLOAT NOT NULL, 
	dtw_cost FLOAT, 
	peak_value FLOAT, 
	duration_ms INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(session_id) REFERENCES sessions (id) ON DELETE CASCADE, 
	FOREIGN KEY(exercise_id) REFERENCES exercises (id)
);

CREATE INDEX ix_movement_results_session_id ON movement_results (session_id);

CREATE TABLE patient_checkins (
	id SERIAL NOT NULL, 
	patient_id INTEGER NOT NULL, 
	session_id INTEGER, 
	stage VARCHAR(8) NOT NULL, 
	comfort_response VARCHAR(24) NOT NULL, 
	note VARCHAR(500) NOT NULL, 
	assistance_requested BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(session_id) REFERENCES sessions (id) ON DELETE SET NULL
);

CREATE INDEX ix_patient_checkins_patient_id ON patient_checkins (patient_id);

CREATE TABLE repetition_records (
	id SERIAL NOT NULL, 
	session_id INTEGER NOT NULL, 
	exercise_id INTEGER NOT NULL, 
	target_reps INTEGER NOT NULL, 
	repetition_count INTEGER NOT NULL, 
	attempted_reps INTEGER NOT NULL, 
	correction_count INTEGER NOT NULL, 
	unable_count INTEGER NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	skip_reason VARCHAR(160) NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_rep_session_exercise UNIQUE (session_id, exercise_id), 
	FOREIGN KEY(session_id) REFERENCES sessions (id) ON DELETE CASCADE, 
	FOREIGN KEY(exercise_id) REFERENCES exercises (id)
);

CREATE INDEX ix_repetition_records_session_id ON repetition_records (session_id);

