module ed_ts_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
