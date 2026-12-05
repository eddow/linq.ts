module lq_join_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
