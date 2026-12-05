module core_ordering_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
