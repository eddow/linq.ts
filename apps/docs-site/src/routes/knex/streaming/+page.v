module knex_stream_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
