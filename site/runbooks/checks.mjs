// In season.json order. Only a matching published drill can create a runbook.
export const checks = {
  'swapped-seats':
    'In a test database, start A4 → B9 and B9 → A4 together. Confirm neither transaction reports 40P01 and each seat has one owner after both requests finish.',
  'last-workers':
    'Repeat the rollout in staging with old and new pools open. Confirm all ten workers become ready, ordinary sessions stay below the limit and a separate client can still connect.',
  'last-ticket':
    'Race two reservations for the final test ticket. Confirm one booking and one payment request. The other request should see sold out after a fresh read.',
  'shrinking-volume':
    'Follow one test change through the reader. Confirm its receipt downstream, the slot’s restart_lsn advances and retained WAL stops growing across checkpoints.',
  'frozen-menu':
    'Run the report and schema change together in staging. Verify the waiting change times out within budget, new menu reads complete and the column exists after the later retry.',
  'paired-coupons':
    'Run the coupon script for two test baskets. Check each basket’s keys share a slot, each total changes once and a rejected coupon leaves both values unchanged.',
  'missing-drafts':
    'Save and read back a draft as large as the failed one. Check existing drafts still load and memory stays below maxmemory during a representative batch.',
  'stuck-score':
    'Send a test goal through the writer after a staging failover. Check the new primary accepts it once and viewers see the same score after replication catches up.',
  'vanishing-sizes':
    'Run both application versions against a test item. Confirm the legacy key remains a hash, the new key has its expected type and both readers return the same stock.',
  'missing-parcel':
    'Submit a test parcel with the largest supported photo. Confirm the record stays under the producer limit, receives a broker acknowledgement and its photo reference resolves for the consumer.',
  'looping-captions':
    'Time the slowest test batch between polls. Confirm it fits the poll interval, the consumer keeps its partition and the next committed offset follows the last completed clip.',
  'double-points':
    'In a sandbox, stop the worker after the award commits but before acknowledgement. Deliver the event again and confirm both attempts resolve to one ledger entry and one balance increase.',
  'locked-inbox':
    'Check the corrected message and its successor in the same group. Confirm both reach their destination once, in the required order, and the validation failure stops recurring.',
  'overlapping-exports':
    'Run a test export longer than the initial visibility window. Confirm renewals cover the render, the queue receives an acknowledgement and a repeated delivery returns the same output ID.',
  'silent-warehouse':
    'Match the oldest pending outbox IDs to broker acknowledgements and warehouse receipts. Check each has one committed effect and a fresh order reaches the warehouse within target.',
  'after-the-move':
    'After the negative TTL expires, resolve the configured name from the affected worker. Verify the address matches the intended service and a test quote returns through that route.',
  'new-front-door':
    'Request the preview through both hostnames with normal certificate validation enabled. Confirm each connection receives a trusted chain covering its requested name.',
  'one-late-kiosk':
    'Check the kiosk clock against a trusted source after synchronization. Validate the same test ticket on both kiosks with certificate checks enabled and compare the results.',
  'short-lived-links':
    'Repeat the ten-second burst with test payouts. Confirm sockets are reused, local ports remain available and every test ID reaches the partner sandbox once.',
  'silent-charts':
    'Send a numbered test batch over the affected route. Check every packet fits the path MTU and the receiver records every sample ID, including the largest detail record.',
  'cut-short':
    'Process the same album at the revised concurrency. Compare output count with the source, check peak memory against the container limit and verify the restart count stays flat.',
  'only-on-green':
    'Run the published image on each target architecture. Check the entry point starts and both pools can render the same sample thumbnail.',
  'last-song':
    'Scan a test playlist longer than the process descriptor limit, including an unreadable track. Confirm open handles return near baseline after each batch and later tracks still load.',
  'running-but-empty':
    'Watch the new pod become ready and appear in the service endpoints. Send a product lookup through the service and confirm the response came from the new revision.',
  'long-pause':
    'Render the full report twice in one test process. Compare post-collection heap between batches, check completed pages are released and verify both files contain all expected pages.',
  'sixteenth-call':
    'Send a test batch larger than the reservation. Check peak concurrency stays within the allocation, the queue drains without throttling and every invoice has one output.',
  'drain-on-hold':
    'Watch ready replicas through a planned staging drain. Confirm they stay at or above the budget minimum and the replacement becomes ready before the next eviction.',
  'no-room-east':
    'Confirm all requested workers join the intended subnet and accept test jobs. Recount free addresses after primary and secondary assignments and compare with the next scale-out requirement.',
  'clean-machine':
    'Use a fresh checkout on a clean runner with the CI npm settings. Verify npm ci, compilation and tests pass and the lockfile stays unchanged.',
  'one-missing-build':
    'Run the complete build matrix. Download every expected archive from that run and compare its platform and checksum with the producing job’s output.',
  'feed-format':
    'Send a test batch through the real adapter to staging. Check the declared format matches the bytes and the accepted batch has one receipt with the expected record count.',
  'contract-bundle':
    'Test archives just below and above the agreed limit. Check the smaller one has a receipt for every page and the larger one returns a clear rejection without a partial record.',
  'pickup-window':
    'Exercise old and new client fixtures against the released schema in staging. Confirm supported requests reserve one slot and rejected requests leave availability unchanged.',
  'endless-export':
    'Export a fixed test feed from the last verified cursor. Check each cursor advances until the final page, then compare distinct IDs with the source and check for repeated rows.',
  'blank-balance':
    'Query a fixture with a known balance. Confirm the returned amount matches the ledger, the errors array has no balance error and the profile still renders.',
  'odd-penny':
    'Recalculate the test invoice using the agreed rounding rule. Confirm allocated line taxes sum to invoice tax and the posted amount matches the customer total to the cent.',
  'morning-ledger':
    'Compare receipts just before and after local midnight with both daily reports. Check each ID appears on its intended business date once and the two-day total matches the till.',
  'parcel-detour':
    'Apply the newer test scan, then deliver the older scan twice. Confirm the stored revision stays at the newer value and both tracking views still show the delivered state.',
  'broken-directory':
    'Import a test file with a quoted comma and escaped quote in a company name. Check the city and team stay in their columns and source IDs match the published snapshot.',
  'empty-neighbors':
    'Query a known article using the same encoder as the active index. Check the expected neighbors return and compare relevance with the reference set before switching indexes.',
  'long-brief':
    'Count the complete test prompt plus its output allowance against the model limit. Run the longest supported brief and check that every required source still appears in the report.',
  'last-bracket':
    'Validate each section against its schema and inspect its finish reason. Compare the combined record IDs with the input list for omissions or duplicates before publishing.',
  'portrait-reel':
    'Decode the exported reel and inspect the first and last frames. Verify even dimensions, the expected frame count and intact crop edges after padding.',
  'racing-narrator':
    'Divide the decoded sample count per channel by the output sample rate. Check that duration against the original and compare the first and final spoken cues with their captions.',
  'halftime-cut':
    'Inspect decode timestamps on each stream across the splice. Confirm they increase in the output time base and play through the join to check for a stall or audio drift.',
}
