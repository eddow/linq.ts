module lq_v1_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
