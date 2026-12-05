// Docs home: static shell — no load payload; ping keeps the API dispatch 200.
module overview_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'linq.ts docs'
}
