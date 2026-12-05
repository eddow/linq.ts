module core_joins_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
