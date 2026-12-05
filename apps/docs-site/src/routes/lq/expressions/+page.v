module lq_expr_page

@[get]
pub fn ping(req SwelteRequest) string {
	_ = req
	return 'ok'
}
