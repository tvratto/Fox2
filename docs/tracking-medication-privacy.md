# FOX2 medication sync during testing

Saving a comparison with medication from the usual FOX2 device URL stores the drug and dose in `testMedication` on the existing Supabase Tracking record. The same comparison can then be opened on a second phone using the same FOX2 device ID. Open and save an existing browser-only comparison to sync its medication.

The current Tracking RPC lets callers look up a record with the FOX2 device ID alone. Anyone with that ID can retrieve a synced medication and dose. This access model is temporary for testing. New share snapshots omit the medication field from active and historical comparisons.

Before opening medication sync beyond testing, require a sign-in and enforce access on the server. Move the medication details to protected storage and remove them from device-ID-only Tracking records. Keep medication details out of share snapshots.
