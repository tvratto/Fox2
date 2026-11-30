# FOX2 medication sync during testing

Testers can add `medication-test=1` to their usual FOX2 device URL, then explicitly save a comparison with medication. The existing Supabase Tracking record stores the drug and dose in `testMedication`. The same comparison can then be opened on a second phone using the same FOX2 device ID. The test flag enables saving for that comparison and is not a security control. Opening an existing comparison does not upload browser-only medication data.

The current Tracking RPC lets callers look up a record with the FOX2 device ID alone. Anyone with that ID can retrieve a medication and dose saved in this test mode. Use this flow for testing only. New share snapshots omit the test medication field from active and historical comparisons.

Before opening medication sync beyond testing, require a sign-in and enforce access on the server. Move the medication details to protected storage, remove the test fields from device-ID-only Tracking records, and retire the test flag. Keep medication details out of share snapshots.
